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

func TestActivityProjectionPrivacy(t *testing.T) {
	var raw map[string]any
	json.Unmarshal([]byte(`{"token":"private","health":{"aw_status":"AFK","raw":"private"},"scene":{"primary_scene":"hidden","current_focus":{"title":"hidden"},"threads":[{"name":"hidden"}]}}`), &raw)
	status := StatusFromDashboard(raw)
	data, _ := json.Marshal(status)
	if strings.Contains(string(data), "private") || status["scene"] != nil {
		t.Fatal("private status data exposed")
	}
	details := DetailsFromDashboard(raw)
	if details["focus"] != nil || len(details["threads"].([]any)) != 0 {
		t.Fatal("inactive focus exposed")
	}
}
func TestSceneAWWeeklySummary(t *testing.T) {
	daily := []map[string]any{}
	for i := 1; i <= 7; i++ {
		daily = append(daily, map[string]any{"date": fmt.Sprintf("2026-12-%02d", i), "seconds": 60, "title": "private"})
	}
	for _, n := range []int{7, 6} {
		t.Run(fmt.Sprint(n), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "GET" || r.URL.RequestURI() != "/api/v1/plugins/extensions/astrbot_plugin_scene_aw/activity/summary?days=7" || r.Header.Get("X-API-Key") != "test-key" {
					t.Error("unexpected plugin request")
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
				return map[string]any{"api.astrbot.url": server.URL + "/", "api.astrbot.token": "test-key"}, nil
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
