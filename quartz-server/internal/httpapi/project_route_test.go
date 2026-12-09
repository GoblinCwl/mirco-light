package httpapi

import (
	"database/sql"
	_ "modernc.org/sqlite"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestProjectRoute(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{"CREATE TABLE content(type TEXT,slug TEXT,title TEXT,description TEXT)", "CREATE TABLE content_sources(type TEXT,checked_at TEXT)", "CREATE TABLE videos(bvid TEXT,title TEXT,description TEXT,cover TEXT,published_at TEXT,duration INTEGER)", "CREATE TABLE video_meta(key TEXT,value TEXT)", "INSERT INTO content VALUES('repo','Repo/CloudArc','CloudArc','Cloud gaming')", "INSERT INTO videos VALUES('BV1234567890','Video title','Video description','','',10)", "INSERT INTO video_meta VALUES('test_videos','[{\"bvid\":\"BVabcdefghij\"}]')"} {
		if _, err = db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	s := Server{DB: db, Origin: "https://example.org", PublicDirectory: t.TempDir()}
	for _, section := range []string{"Repo", "Video"} {
		dir := filepath.Join(s.PublicDirectory, section)
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(`<head><link rel="canonical" href="https://example.org/"/><meta property="og:url" content="stale"/><meta property="twitter:url" content="stale"/></head>`), 0600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(path string, status int, shell string) {
		t.Helper()
		r := httptest.NewRequest("GET", "/internal/project/route", nil)
		r.Header.Set("X-Project-Path", path)
		r.Header.Set("X-Project-Query", "utm_source=test&tab=commits")
		w := httptest.NewRecorder()
		s.projectRoute(w, r)
		if status == 200 {
			for _, property := range []string{"og:url", "twitter:url"} {
				if strings.Count(w.Body.String(), `property="`+property+`"`) != 1 || !strings.Contains(w.Body.String(), `property="`+property+`" content="https://example.org`+shell+`"`) {
					t.Fatalf("incorrect %s for %s", property, path)
				}
			}
		}
		if w.Code != status || (status == 200 && (!strings.Contains(w.Body.String(), `href="https://example.org`+shell+`"`) || strings.Count(w.Body.String(), `rel="canonical"`) != 1)) {
			t.Fatalf("%s: %d %v", path, w.Code, w.Header())
		}
	}
	check("/Repo/cloudarc/", 200, "/Repo/CloudArc/?tab=commits")
	check("/Video/BV1234567890", 200, "/Video/BV1234567890/")
	check("/Video/BVabcdefghij", 200, "/Video/BVabcdefghij/")
	check("/Repo/missing/", 503, "")
	check("/Video/BV0000000000/", 503, "")
	for _, q := range []string{"INSERT INTO content_sources VALUES('repo','today')", "INSERT INTO video_meta VALUES('last_success','today')"} {
		if _, err = db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	check("/Repo/missing/", 404, "")
	check("/Repo/CloudArc/extra/", 404, "")
	check("/Video/BV0000000000/", 404, "")
	check("/Video/invalid/", 404, "")
	if _, err = db.Exec("DROP TABLE videos"); err != nil {
		t.Fatal(err)
	}
	check("/Video/BV1234567890", 503, "")
}

func TestVideoCollectionRoute(t *testing.T) {
	library := map[string]any{"updatedAt": "today", "collectionsUpdatedAt": "today", "collections": []any{map[string]any{"id": "series-1", "kind": "series", "bvids": []any{"BV1234567890"}}}, "videos": []map[string]any{{"bvid": "BV1234567890"}}}
	for _, tc := range []struct {
		id     string
		exists bool
	}{{"series-1", true}, {"missing", false}, {"other", false}} {
		exists, ready := collectionPage(library, tc.id)
		if exists != tc.exists || !ready {
			t.Fatalf("%s: %t %t", tc.id, exists, ready)
		}
	}
	library["videos"] = []map[string]any{{"bvid": "BVabcdefghij"}}
	if exists, _ := collectionPage(library, "other"); !exists {
		t.Fatal("missing standalone videos")
	}
	delete(library, "collectionsUpdatedAt")
	if _, ready := collectionPage(library, "missing"); ready {
		t.Fatal("incomplete library marked ready")
	}
}
