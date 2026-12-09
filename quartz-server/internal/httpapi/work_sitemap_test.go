package httpapi

import (
	"database/sql"
	"encoding/xml"
	_ "modernc.org/sqlite"
	"net/http/httptest"
	"testing"
)

func TestWorkSitemap(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	run := func(stmt string) {
		t.Helper()
		if _, err := db.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	run("CREATE TABLE content_sources(type TEXT,checked_at TEXT)")
	run("CREATE TABLE content(type TEXT,slug TEXT,encrypted INTEGER)")
	s := Server{DB: db, Origin: "https://example.org"}
	fetch := func() *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		s.workSitemap(w, httptest.NewRequest("GET", "/sitemap-works.xml", nil))
		return w
	}
	if w := fetch(); w.Code != 503 {
		t.Fatalf("empty index status %d", w.Code)
	}
	run("INSERT INTO content_sources VALUES ('video','today'),('repo','today'),('share','today')")
	run("INSERT INTO content VALUES ('repo','Repo/A&B',0),('share','Share/locked',1),('article','Memo/note',0)")
	var set workURLSet
	w := fetch()
	if err := xml.Unmarshal(w.Body.Bytes(), &set); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || len(set.URLs) != 1 || set.URLs[0].Location != "https://example.org/Repo/A&B/" {
		t.Fatalf("unexpected sitemap %s", w.Body.String())
	}
	run("DELETE FROM content")
	w = fetch()
	var empty workURLSet
	if err := xml.Unmarshal(w.Body.Bytes(), &empty); err != nil || len(empty.URLs) != 0 {
		t.Fatalf("stale sitemap %s", w.Body.String())
	}
}
