package adapters

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSceneCenterWeeklySummary(t *testing.T) {
	daily := []map[string]any{}
	for i := 1; i <= 7; i++ {
		daily = append(daily, map[string]any{"date": fmt.Sprintf("2026-12-%02d", i), "seconds": 60, "title": "private"})
	}
	for _, n := range []int{7, 6} {
		t.Run(fmt.Sprint(n), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "GET" || r.URL.Path != "/api/v1/activity" || r.URL.Query().Get("source") != "AW & PC" || r.URL.Query().Get("days") != "7" || r.URL.Query().Get("token") != "test-key" {
					t.Error("unexpected activity request")
					w.WriteHeader(400)
					return
				}
				json.NewEncoder(w).Encode(map[string]any{
					"startDate": "2026-12-01", "endDate": "2026-12-07", "timezone": "Asia/Shanghai", "updatedAt": "2026-12-07T03:00:00Z", "totalSeconds": 420, "daily": daily[:n], "device": "private",
					"categories": []any{map[string]any{"name": "游戏", "percent": 100, "seconds": 420, "color": "#123456", "debug": "private", "apps": []any{map[string]any{"name": "Steam", "seconds": 420, "title": "private"}}}},
				})
			}))
			defer server.Close()
			m := Manager{Settings: func(context.Context) (map[string]any, error) {
				return map[string]any{"api.sceneCenter.url": server.URL + "/", "api.sceneCenter.token": "test-key", "api.sceneCenter.source": "AW & PC"}, nil
			}}
			v, err := m.collectActivityWatch(context.Background())
			if n != 7 {
				if err == nil {
					t.Fatal("accepted incomplete summary")
				}
				return
			}
			if err != nil || v["totalSeconds"] != float64(420) {
				t.Fatal(v, err)
			}
			data, _ := json.Marshal(v)
			if strings.Contains(string(data), "private") || !strings.Contains(string(data), "Steam") {
				t.Fatal(string(data))
			}
		})
	}
}

func TestSceneCenterActivity(t *testing.T) {
	const token = "测试 +&?#="
	calls := map[string]int{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if r.Method != "GET" || q.Get("token") != token || r.Header.Get("Authorization") != "" {
			t.Error("wrong authentication")
		}
		calls[r.URL.Path]++
		switch r.URL.Path {
		case "/api/v1/scene":
			fmt.Fprint(w, `{"Presence":"active","PresenceChecked":"2026-12-07T03:00:00Z","Scenes":[{"Name":"coding","Role":"primary","Start":"2026-12-07T02:30:00Z","Sources":["private"]},{"Name":"music","Role":"secondary"},{"Name":"chat","Role":"secondary"},{"Name":"excess","Role":"secondary"}]}`)
		case "/api/v1/history":
			if q.Get("role") != "primary" || q.Get("status") != "ended" || q.Get("order") != "desc" || q.Get("limit") != "1" {
				t.Error("unexpected history query")
			}
			fmt.Fprint(w, `[{"Role":"primary","Name":"reading","End":"2026-12-07T02:30:00Z","Sources":["private"]}]`)
		default:
			t.Error("unexpected endpoint")
		}
	}))
	defer server.Close()
	m := Manager{Settings: func(context.Context) (map[string]any, error) {
		return map[string]any{"api.sceneCenter.url": server.URL, "api.sceneCenter.token": token}, nil
	}}
	status, _ := m.Activity(t.Context(), false)
	if status["scene"] != "coding" || status["threads"] != nil || calls["/api/v1/history"] != 0 {
		t.Fatal(status)
	}
	for range 2 {
		v, _ := m.Activity(t.Context(), true)
		raw, _ := json.Marshal(v)
		if len(list(v["threads"])) != 3 || object(v["previousScene"])["name"] != "reading" || strings.Contains(string(raw), "private") || strings.Contains(string(raw), "excess") {
			t.Fatal(v)
		}
	}
	if calls["/api/v1/scene"] != 1 || calls["/api/v1/history"] != 1 {
		t.Fatal(calls)
	}
}

func TestSceneCenterSceneFallback(t *testing.T) {
	for _, presence := range []string{"active", "away", "offline", "unknown", ""} {
		raw := map[string]any{"Presence": presence, "Scenes": []any{map[string]any{"Name": "在家阅读", "Role": "primary"}}}
		if v := projectActivity(raw, true); v["scene"] != "在家阅读" || v["state"] != "active" {
			t.Fatal(v)
		}
		for _, name := range []any{nil, " ", "未命名场景", 42} {
			raw["Scenes"] = []any{map[string]any{"Name": name, "Role": "primary"}, map[string]any{"Name": "music", "Role": "secondary"}}
			v := projectActivity(raw, true)
			if v["state"] != "unknown" || v["label"] != "神隠し🍃" || v["scene"] != nil || len(list(v["threads"])) != 0 {
				t.Fatal(v)
			}
		}
	}
	m := Manager{Settings: func(context.Context) (map[string]any, error) { return map[string]any{}, nil }}
	v, _ := m.Activity(t.Context(), true)
	if v["state"] != "unknown" {
		t.Fatal(v)
	}
	if _, err := m.collectActivityWatch(t.Context()); err == nil {
		t.Fatal("missing token")
	}
}
