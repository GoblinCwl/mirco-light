package community

import (
	"context"
	"fmt"
	"time"
)

// Record homepage failures without automatically disabling or clearing site data.
func (s Store) checkHomepageSnapshot(ctx context.Context, friend Friend, now time.Time) (Friend, bool, error) {
	day := now.In(time.FixedZone("Asia/Shanghai", 8*3600)).Format("2006-01-02")
	if friend.Status != "展示中" {
		return friend, false, nil
	}
	own, cancel := context.WithTimeout(ctx, time.Minute)
	checkErr := s.CheckHomepage(own, friend.URL)
	cancel()
	if ctx.Err() != nil {
		return friend, false, ctx.Err()
	}
	count := 0
	message := ""
	status := friend.Status
	if checkErr != nil {
		count = friend.HealthFailures + 1
		message = checkErr.Error()
	}
	if len([]rune(message)) > 255 {
		message = string([]rune(message)[:255])
	}
	reset := ""
	if checkErr == nil {
		reset = "inspection_failures=0,inspection_failed_on='',"
	}
	_, err := s.DB.ExecContext(ctx, "UPDATE friends SET "+reset+"health_failures=?,health_checked_on=?,health_error=?,status=? WHERE id=? AND url=? AND status='展示中' AND health_failures=? AND health_checked_on=?", count, day, message, status, friend.ID, friend.URL, friend.HealthFailures, friend.HealthCheckedOn)
	if err != nil {
		return friend, false, err
	}
	current, err := s.friendByID(ctx, friend.ID)
	if err != nil {
		return friend, false, err
	}
	if checkErr != nil {
		checkErr = fmt.Errorf("%w: %w", ErrHomepageInspectionFailed, checkErr)
	}
	return current, current.Status == "展示中" && current.HealthFailures == 0 && current.HealthCheckedOn == day, checkErr
}
