package publicfetch

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"goblincwl/quartz-server/internal/taskruns"
	"io"
	"net"
	"net/http"
	"net/http/httptrace"
	"net/netip"
	"net/url"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// Trace the actual socket attempts because a hostname can resolve to several edges.
func probeHomepage(ctx context.Context, address, accept string) error {
	var failed sync.Map
	var retryable atomic.Bool
	run := func(ctx context.Context, label string, client *http.Client) error {
		const attemptTimeout = 30 * time.Second
		transport := client.Transport.(*http.Transport)
		transport.TLSHandshakeTimeout = attemptTimeout
		transport.ResponseHeaderTimeout = attemptTimeout
		client.Timeout = 0
		attempt, cancel := context.WithTimeout(ctx, attemptTimeout)
		defer cancel()
		var peer atomic.Value
		trace := &httptrace.ClientTrace{
			ConnectDone: func(network, address string, err error) {
				peer.Store(address)
				retryable.Store(err != nil)
				if err != nil {
					failed.Store(address, true)
					taskruns.Note(ctx, fmt.Sprintf("%s TCP %s：%v", label, address, err))
				} else {
					taskruns.Note(ctx, label+" TCP "+address+"：已连接")
				}
			},
			TLSHandshakeDone: func(_ tls.ConnectionState, err error) {
				address, _ := peer.Load().(string)
				var timeout net.Error
				retryable.Store(errors.Is(err, syscall.ECONNRESET) || (errors.As(err, &timeout) && timeout.Timeout()))
				if err != nil {
					failed.Store(address, true)
					taskruns.Note(ctx, fmt.Sprintf("%s TLS %s：%s", label, address, requestFailure(err)))
				} else {
					taskruns.Note(ctx, label+" TLS "+address+"：握手成功")
				}
			},
		}
		err := probeOnce(httptrace.WithClientTrace(attempt, trace), address, client, accept)
		if errors.Is(attempt.Err(), context.DeadlineExceeded) {
			if address, ok := peer.Load().(string); ok {
				failed.Store(address, true)
			}
			retryable.Store(true)
		}
		return err
	}
	err := run(ctx, "默认解析", publicClient(safeDial))
	if err == nil || ctx.Err() != nil || !retryable.Load() {
		return err
	}
	taskruns.Note(ctx, "连接失败，使用备用 DNS 重试一次")
	retry := publicClient(func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		ips, err := alternateAddresses(ctx, host)
		if err != nil {
			return nil, err
		}
		candidates := ips[:0]
		for _, ip := range ips {
			if !PublicIP(ip) {
				return nil, errors.New("远程资源地址不能指向内部网络")
			}
			if _, tried := failed.Load(net.JoinHostPort(ip.Unmap().String(), port)); !tried {
				candidates = append(candidates, ip)
			}
		}
		return dialPublic(ctx, network, port, candidates)
	})
	if retryErr := run(ctx, "备用解析", retry); retryErr != nil {
		return fmt.Errorf("%w；备用解析重试失败：%v", err, retryErr)
	}
	return nil
}

func alternateAddresses(ctx context.Context, host string) ([]netip.Addr, error) {
	if ip, err := netip.ParseAddr(host); err == nil {
		return []netip.Addr{ip}, nil
	}
	client := &http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	var ips []netip.Addr
	for _, kind := range []string{"A", "AAAA"} {
		endpoint := "https://dns.alidns.com/resolve?edns_client_subnet=0.0.0.0%2F0&type=" + kind + "&name=" + url.QueryEscape(host)
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return nil, err
		}
		res, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		var response struct {
			Status int
			Answer []struct {
				Type int
				Data string
			}
		}
		err = json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&response)
		res.Body.Close()
		if err != nil || res.StatusCode != 200 || response.Status != 0 {
			return nil, errors.New("远程资源 DNS 解析失败")
		}
		for _, answer := range response.Answer {
			if answer.Type != 1 && answer.Type != 28 {
				continue
			}
			ip, err := netip.ParseAddr(answer.Data)
			if err != nil {
				return nil, err
			}
			ips = append(ips, ip)
		}
	}
	return ips, nil
}
