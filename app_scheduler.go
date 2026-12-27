package main

import (
	"context"
	"sync"
)

// conversionGate ограничивает число одновременных дочерних процессов ImageMagick.
// Foreground-запрос (текущий кадр) имеет приоритет: при его появлении очередь
// фоновых prefetch-задач сбрасывается, а новые фоновые задачи не ставятся в очередь,
// пока идёт foreground-конвертация.
type conversionGate struct {
	mu sync.Mutex

	fgLimit    int
	bgLimit    int
	thumbLimit int

	activeFG    int
	activeBG    int
	activeThumb int
	bgCancel    context.CancelFunc

	fgWait    []chan struct{}
	bgWait    []chan bool
	thumbWait []chan struct{}
}

func newConversionGate() *conversionGate {
	return &conversionGate{fgLimit: 2, bgLimit: 1, thumbLimit: 1}
}

func (g *conversionGate) acquireFG() {
	g.mu.Lock()
	// Foreground важнее: отменяем активную и ещё не начатые фоновые задачи.
	if g.bgCancel != nil {
		g.bgCancel()
		g.bgCancel = nil
	}
	for _, ch := range g.bgWait {
		ch <- false
	}
	g.bgWait = nil
	if g.activeFG < g.fgLimit {
		g.activeFG++
		g.mu.Unlock()
		return
	}
	ch := make(chan struct{})
	g.fgWait = append(g.fgWait, ch)
	g.mu.Unlock()
	<-ch
}

func (g *conversionGate) releaseFG() {
	g.mu.Lock()
	if g.activeFG > 0 {
		g.activeFG--
	}
	for g.activeFG < g.fgLimit && len(g.fgWait) > 0 {
		ch := g.fgWait[0]
		g.fgWait = g.fgWait[1:]
		g.activeFG++
		close(ch)
	}
	g.mu.Unlock()
}

func (g *conversionGate) acquireBG() bool {
	g.mu.Lock()
	if g.activeFG > 0 || len(g.fgWait) > 0 {
		g.mu.Unlock()
		return false // foreground уже работает — prefetch не нужен
	}
	if g.activeBG < g.bgLimit {
		g.activeBG++
		g.mu.Unlock()
		return true
	}
	ch := make(chan bool, 1)
	g.bgWait = append(g.bgWait, ch)
	g.mu.Unlock()
	return <-ch
}

func (g *conversionGate) setBGCancel(cancel context.CancelFunc) {
	g.mu.Lock()
	g.bgCancel = cancel
	g.mu.Unlock()
}

func (g *conversionGate) clearBGCancel() {
	g.mu.Lock()
	g.bgCancel = nil
	g.mu.Unlock()
}

func (g *conversionGate) releaseBG() {
	g.mu.Lock()
	g.bgCancel = nil
	if g.activeBG > 0 {
		g.activeBG--
	}
	if g.activeBG < g.bgLimit && g.activeFG == 0 && len(g.fgWait) == 0 && len(g.bgWait) > 0 {
		ch := g.bgWait[0]
		g.bgWait = g.bgWait[1:]
		g.activeBG++
		ch <- true
	}
	g.mu.Unlock()
}

func (g *conversionGate) acquireThumb() {
	g.mu.Lock()
	if g.activeThumb < g.thumbLimit {
		g.activeThumb++
		g.mu.Unlock()
		return
	}
	ch := make(chan struct{})
	g.thumbWait = append(g.thumbWait, ch)
	g.mu.Unlock()
	<-ch
}

func (g *conversionGate) releaseThumb() {
	g.mu.Lock()
	if g.activeThumb > 0 {
		g.activeThumb--
	}
	for g.activeThumb < g.thumbLimit && len(g.thumbWait) > 0 {
		ch := g.thumbWait[0]
		g.thumbWait = g.thumbWait[1:]
		g.activeThumb++
		close(ch)
	}
	g.mu.Unlock()
}
