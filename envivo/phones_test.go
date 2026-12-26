package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPhonesAreListed(t *testing.T) {
	h := guard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	r := httptest.NewRequest("GET", "http://192.168.0.5:8765/remote", nil)
	r.RemoteAddr = "192.168.0.20:5000"
	r.Header.Set("User-Agent", "Mozilla/5.0 (iPhone)")
	h.ServeHTTP(httptest.NewRecorder(), r)
	l := visitorList()
	if len(l) != 1 || l[0].Device != "iPhone" || l[0].Status == "" {
		t.Fatalf("%+v", l)
	}
}
