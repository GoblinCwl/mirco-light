package adapters

import (
	"context"
	"errors"
	"net/url"
	"regexp"
	"time"
)

var activityColor = regexp.MustCompile(`(?i)^#[a-f0-9]{3}(?:[a-f0-9]{3})?$`)

func (m *Manager) collectActivityWatch(ctx context.Context) (map[string]any, error) {
	values, err := m.Settings(ctx)
	if err != nil {
		return nil, err
	}
	source := setting(values, "api.sceneCenter.source", "ActivityWatch")
	result, err := m.sceneCenter(ctx, values, "activity", url.Values{"source": {source}, "days": {"7"}}, 40*time.Second)
	if err != nil {
		return nil, err
	}
	raw := object(result)
	// Keep only public statistics in the persisted snapshot.
	invalid := errors.New("活动数据源返回的七日汇总无效")
	start, err := time.Parse(time.DateOnly, text(raw["startDate"]))
	categories, ok := raw["categories"].([]any)
	daily := list(raw["daily"])
	if err != nil || len(daily) != 7 || !ok || raw["timezone"] != "Asia/Shanghai" || text(raw["endDate"]) != start.AddDate(0, 0, 6).Format(time.DateOnly) || timestamp(raw["updatedAt"]) == nil || number(raw["totalSeconds"]) == nil {
		return nil, invalid
	}
	for i, v := range daily {
		day := object(v)
		if day["date"] != start.AddDate(0, 0, i).Format(time.DateOnly) || number(day["seconds"]) == nil {
			return nil, invalid
		}
		daily[i] = map[string]any{"date": day["date"], "seconds": day["seconds"]}
	}
	for i, v := range categories {
		c := object(v)
		apps, ok := c["apps"].([]any)
		if !ok || text(c["name"]) == "" || number(c["seconds"]) == nil || number(c["percent"]) == nil {
			return nil, invalid
		}
		color := text(c["color"])
		if !activityColor.MatchString(color) {
			color = "#64748b"
		}
		for j, item := range apps {
			app := object(item)
			if text(app["name"]) == "" || number(app["seconds"]) == nil {
				return nil, invalid
			}
			apps[j] = map[string]any{"name": app["name"], "seconds": app["seconds"]}
		}
		categories[i] = map[string]any{"name": c["name"], "seconds": c["seconds"], "percent": c["percent"], "color": color, "apps": apps}
	}
	return map[string]any{
		"startDate": raw["startDate"], "endDate": raw["endDate"], "timezone": raw["timezone"],
		"totalSeconds": raw["totalSeconds"], "daily": daily, "categories": categories,
		"updatedAt": timestamp(raw["updatedAt"]), "lastActivity": timestamp(raw["lastActivity"]),
	}, nil
}

func (m *Manager) RefreshSummary(ctx context.Context) error {
	_, err := m.Cache.Get(ctx, "activitywatch-refresh", 0, false, func(ctx context.Context) (map[string]any, error) {
		value, err := m.collectActivityWatch(ctx)
		if err != nil {
			if previous, readErr := m.Saved(ctx, "activitywatch-summary"); readErr == nil && previous != nil {
				previous["stale"] = true
				_ = m.Save(ctx, "activitywatch-summary", previous)
			}
			return nil, err
		}
		value["stale"] = false
		if err = m.Save(ctx, "activitywatch-summary", value); err != nil {
			return nil, err
		}
		return value, nil
	})
	return err
}
func (m *Manager) Summary(ctx context.Context) (map[string]any, error) {
	value, err := m.Saved(ctx, "activitywatch-summary")
	if err != nil {
		return nil, err
	}
	if value == nil {
		if err = m.RefreshSummary(ctx); err != nil {
			return nil, err
		}
		value, err = m.Saved(ctx, "activitywatch-summary")
		if err != nil {
			return nil, err
		}
	}
	if date, err := time.Parse(time.RFC3339Nano, text(value["updatedAt"])); err != nil || time.Since(date) > 20*time.Minute {
		value["stale"] = true
	}
	out := map[string]any{}
	for _, key := range []string{"startDate", "endDate", "timezone", "totalSeconds", "daily", "categories", "updatedAt", "lastActivity", "stale"} {
		out[key] = value[key]
	}
	return out, nil
}
