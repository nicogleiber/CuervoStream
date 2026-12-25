package main

import "testing"

func TestParseFeed(t *testing.T) {
	for _, in := range []string{
		`<?xml version="1.0" encoding="ISO-8859-1"?><rss><channel><title>Diario</title><item><title><![CDATA[Econom` + "\xed" + `a &amp; m` + "\xe1" + `s]]></title></item></channel></rss>`,
		`<feed xmlns="http://www.w3.org/2005/Atom"><title>Diario</title><entry><title>Uno&nbsp;dos</title></entry></feed>`,
	} {
		title, items, err := parseFeed([]byte(in))
		if err != nil || title != "Diario" || len(items) != 1 {
			t.Fatal(title, items, err)
		}
		t.Log(items)
	}
}
