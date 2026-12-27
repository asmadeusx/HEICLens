package main

import (
	"os"
	"strconv"
	"sync"
)

const maxMetaCache = 64

type metaEntry struct {
	stamp     string
	exif      map[string]string
	hasExif   bool
	frames    int
	hasFrames bool
}

type metaCache struct {
	mu    sync.Mutex
	items map[string]*metaEntry
	order []string
}

func newMetaCache() *metaCache {
	return &metaCache{items: make(map[string]*metaEntry)}
}

func fileStamp(fi os.FileInfo) string {
	return strconv.FormatInt(fi.ModTime().UnixNano(), 10) + "|" + strconv.FormatInt(fi.Size(), 10)
}

func cloneStrings(m map[string]string) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

func (c *metaCache) touchLocked(path string) {
	for i, p := range c.order {
		if p == path {
			c.order = append(c.order[:i], c.order[i+1:]...)
			break
		}
	}
	c.order = append(c.order, path)
	for len(c.order) > maxMetaCache {
		old := c.order[0]
		c.order = c.order[1:]
		delete(c.items, old)
	}
}

func (c *metaCache) entryLocked(path, stamp string) *metaEntry {
	e, ok := c.items[path]
	if !ok || e.stamp != stamp {
		e = &metaEntry{stamp: stamp}
		c.items[path] = e
	}
	c.touchLocked(path)
	return e
}

func (c *metaCache) getExif(path, stamp string) (map[string]string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.items[path]
	if !ok || e.stamp != stamp || !e.hasExif {
		return nil, false
	}
	c.touchLocked(path)
	return cloneStrings(e.exif), true
}

func (c *metaCache) setExif(path, stamp string, data map[string]string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.entryLocked(path, stamp)
	e.exif = cloneStrings(data)
	e.hasExif = true
}

func (c *metaCache) getFrames(path, stamp string) (int, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.items[path]
	if !ok || e.stamp != stamp || !e.hasFrames {
		return 0, false
	}
	c.touchLocked(path)
	return e.frames, true
}

func (c *metaCache) setFrames(path, stamp string, frames int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.entryLocked(path, stamp)
	e.frames = frames
	e.hasFrames = true
}
