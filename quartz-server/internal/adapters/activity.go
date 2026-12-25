package adapters

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"time"
)

func (m *Manager) sceneCenter(ctx context.Context, values map[string]any, endpoint string, query url.Values, timeout time.Duration) (any, error) {
	token := text(values["api.sceneCenter.token"])
	if token == "" {
		return nil, errors.New("请在服务接入中配置情景中心登录密码")
	}
	base, err := url.Parse(setting(values, "api.sceneCenter.url", "http://host.docker.internal:8787"))
	if err != nil || (base.Scheme != "http" && base.Scheme != "https") || base.Hostname() == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return nil, errors.New("情景中心服务地址无效")
	}
	query.Set("token", token)
	target := base.JoinPath("api/v1", endpoint)
	target.RawQuery = query.Encode()
	return m.requestWithTimeout(ctx, "GET", target.String(), nil, nil, timeout)
}

func activityTime(v any) any {
	if strings.HasPrefix(text(v), "0001-01-01") {
		return nil
	}
	return timestamp(v)
}

// Only project display fields. Sources include private device identifiers.
func projectActivity(raw map[string]any, details bool) map[string]any {
	out := map[string]any{"state": "unknown", "label": "神隠し🍃", "scene": nil, "updatedAt": activityTime(raw["Checked"])}
	threads := []any{}
	secondary := 0
	for _, item := range list(raw["Scenes"]) {
		v := object(item)
		name, _ := trimmed(v["Name"], 160).(string)
		if name == "" || name == "未命名场景" {
			continue
		}
		role := text(v["Role"])
		switch role {
		case "primary":
			if out["scene"] != nil {
				continue
			}
			out["scene"] = name
		case "secondary":
			if secondary >= 2 {
				continue
			}
			secondary++
		default:
			continue
		}
		if details {
			threads = append(threads, map[string]any{"name": name, "role": role, "startedAt": activityTime(v["Start"]), "confidence": number(v["Confidence"])})
		}
	}
	if out["scene"] != nil {
		out["state"], out["label"] = "active", "活跃"
	} else {
		threads = []any{}
	}
	if details {
		out["threads"] = threads
		out["sceneUpdatedAt"] = activityTime(raw["Checked"])
		out["previousScene"] = nil
	}
	return out
}

func (m *Manager) Activity(ctx context.Context, details bool) (map[string]any, error) {
	values, err := m.Settings(ctx)
	if err != nil {
		return projectActivity(nil, details), nil
	}
	raw, err := m.Cache.Get(ctx, "scene-current", time.Second, false, func(ctx context.Context) (map[string]any, error) {
		v, err := m.sceneCenter(ctx, values, "scene", url.Values{}, 5*time.Second)
		return object(v), err
	})
	if err != nil {
		return projectActivity(nil, details), nil
	}
	out := projectActivity(raw, details)
	if !details {
		return out, nil
	}
	previous, _ := m.Cache.Get(ctx, "scene-previous", time.Second, false, func(ctx context.Context) (map[string]any, error) {
		v, err := m.sceneCenter(ctx, values, "history", url.Values{"role": {"primary"}, "status": {"ended"}, "order": {"desc"}, "limit": {"1"}}, 4*time.Second)
		if err != nil {
			return nil, err
		}
		rows := list(v)
		if len(rows) == 0 {
			return nil, nil
		}
		item := object(rows[0])
		ended := activityTime(item["End"])
		if item["Role"] != "primary" || ended == nil {
			return nil, nil
		}
		return map[string]any{"name": trimmed(item["Name"], 160), "endedAt": ended}, nil
	})
	if previous != nil {
		out["previousScene"] = previous
	}
	return out, nil
}
