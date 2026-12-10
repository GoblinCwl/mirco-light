package httpapi

import (
	"goblincwl/quartz-server/internal/journal"
	"net/http"
)

func (s *Server) siteMonitoring(w http.ResponseWriter, r *http.Request, path string) {
	switch {
	case path == "/observatory" && r.Method == "GET":
		if s.Monitoring == nil {
			JSON(w, 503, map[string]string{"error": "监控数据暂时不可用"})
			return
		}
		snapshot := s.Monitoring.Monitoring
		if r.URL.Query().Get("range") == "30m" {
			snapshot = s.Monitoring.MinuteHistory
		}
		value, err := snapshot(r.Context())
		if err != nil {
			s.fail(w, err)
			return
		}
		authenticated, err := s.Auth.CheckSession(r.Context(), sessionToken(r))
		if err != nil {
			s.fail(w, err)
			return
		}
		if r.URL.Query().Get("range") == "30m" {
			var healthy, checked int
			err := s.DB.QueryRowContext(r.Context(), `SELECT COUNT(CASE WHEN health_error='' AND health_failures=0 THEN 1 END), COUNT(*)
				FROM friends WHERE status='展示中' AND health_checked_on<>''`).Scan(&healthy, &checked)
			if err == nil {
				value["friendInspection"] = map[string]int{"healthy": healthy, "checked": checked}
			}
		}
		value["authenticated"] = authenticated
		JSON(w, 200, value)
	case path == "/observatory/services" && r.Method == "GET":
		if s.Monitoring == nil {
			JSON(w, 503, map[string]string{"error": "服务状态暂时不可用"})
			return
		}
		value, err := s.Monitoring.Services(r.Context())
		if err != nil {
			s.fail(w, err)
			return
		}
		JSON(w, 200, map[string]any{"services": value})
	case path == "/observatory/journal" && r.Method == "GET":
		events, err := (journal.Store{DB: s.DB}).Read(r.Context())
		if err != nil {
			s.fail(w, err)
			return
		}
		JSON(w, 200, map[string]any{"events": events})
	case path == "/observatory/visitors" && r.Method == "GET":
		if s.Visitors == nil {
			JSON(w, 503, map[string]string{"error": "访客统计尚未迁移"})
			return
		}
		value, err := s.Visitors.Timeline(r.Context())
		if err != nil {
			s.fail(w, err)
			return
		}
		JSON(w, 200, value)

	default:
		JSON(w, 404, map[string]string{"error": "接口不存在"})
	}
}
