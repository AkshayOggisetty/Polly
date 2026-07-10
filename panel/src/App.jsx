import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SERVER = import.meta.env.VITE_SERVER || (location.port === '5173' ? 'http://localhost:4000' : undefined);
const fmt = ms => { let s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60;
  return (h?`${h}:`:'') + `${String(m).padStart(2,'0')}:${String(x).padStart(2,'0')}`; };
const QT = { MCQ: 'Multiple choice', TF: 'True / False', FITB: 'Fill in the blank' };

export default function App() {
  const socket = useRef(null);
  const [snap, setSnap] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [tab, setTab] = useState('setup');
  const [cue, setCue] = useState(null);
  const [clock, setClock] = useState(0);
  const sync = useRef({ base: 0, at: Date.now() });

  useEffect(() => {
    const s = io(SERVER); socket.current = s;
    s.on('state', snap => { setSnap(snap); sync.current = { base: snap.elapsedMs, at: Date.now() };
      setCfg(c => c || snap.config); });
    s.on('launch_cue', c => { setCue(c); setTimeout(() => setCue(null), 20000); });
    return () => s.close();
  }, []);
  useEffect(() => { const t = setInterval(() => setClock(sync.current.base + (Date.now() - sync.current.at)), 500); return () => clearInterval(t); }, []);

  const emit = (ev, p) => socket.current?.emit(ev, p);
  const applyConfig = () => emit('config:update', cfg);
  const set = (path, val) => setCfg(c => { const n = structuredClone(c); let o = n; const ks = path.split('.'); while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = val; return n; });

  if (!snap || !cfg) return <div className="app"><p>Connecting to Polly server…</p></div>;
  const running = snap.phase === 'running' || snap.phase === 'break';

  return (
    <div className="app">
      <header>
        <div className="brand"><span className="dot" /> Polly — Control Panel</div>
        <div>
          <span className={'pill ' + (snap.phase === 'break' ? 'break' : running ? 'run' : '')}>{snap.phase}</span>{' '}
          {!running
            ? <button className="btn green" onClick={() => emit('meeting:start')}>Start meeting</button>
            : <button className="btn red" onClick={() => emit('meeting:stop')}>Stop</button>}
        </div>
      </header>

      <div className="tabs">
        {['setup', 'live', 'questions'].map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}
      </div>

      {tab === 'setup' && (
        <>
          <div className="card">
            <h3>Meeting shape</h3>
            <div className="row">
              <div><label>Length (min)</label><input type="number" value={cfg.meeting.lengthMin} onChange={e => set('meeting.lengthMin', +e.target.value)} /></div>
              <div><label>Poll minutes (comma)</label><input value={cfg.meeting.pollMinutes.join(',')} onChange={e => set('meeting.pollMinutes', e.target.value.split(',').map(x => +x.trim()).filter(n=>!isNaN(n)))} /></div>
            </div>
          </div>
          <div className="card">
            <h3>Breaks</h3>
            <label className="chk"><input type="checkbox" checked={cfg.breaks.enabled} onChange={e => set('breaks.enabled', e.target.checked)} /> Enable breaks</label>
            <div className="row">
              <div><label>Every (min)</label><input type="number" value={cfg.breaks.everyMin} onChange={e => set('breaks.everyMin', +e.target.value)} /></div>
              <div><label>Length (min)</label><input type="number" value={cfg.breaks.lengthMin} onChange={e => set('breaks.lengthMin', +e.target.value)} /></div>
            </div>
          </div>
          <div className="card">
            <h3>Notifications</h3>
            <div className="row">
              <div><label>Mode</label><select value={cfg.notifications.mode} onChange={e => set('notifications.mode', e.target.value)}><option value="manual">Manual</option><option value="auto">Auto (by shape)</option></select></div>
              <div><label>Heads-up lead (s)</label><input type="number" value={cfg.notifications.headsUpLeadSec} onChange={e => set('notifications.headsUpLeadSec', +e.target.value)} /></div>
              <div><label>Speaker nudge lead (s)</label><input type="number" value={cfg.notifications.nudgeLeadSec} onChange={e => set('notifications.nudgeLeadSec', +e.target.value)} /></div>
            </div>
          </div>
          <div className="card">
            <h3>Poll</h3>
            <div className="row">
              <div><label>Trigger</label><select value={cfg.poll.triggerMode} onChange={e => set('poll.triggerMode', e.target.value)}><option value="manual">Manual</option><option value="auto">Auto</option></select></div>
              <div><label>Countdown (s)</label><input type="number" value={cfg.poll.countdownSec} onChange={e => set('poll.countdownSec', +e.target.value)} /></div>
              <div><label>Answer in</label><select value={cfg.poll.answerMode} onChange={e => set('poll.answerMode', e.target.value)}><option value="both">Both</option><option value="zoom">Zoom native</option><option value="webroom">Web room</option></select></div>
            </div>
          </div>
          <div className="card">
            <h3>Questions</h3>
            <label>Types</label>
            <div>{Object.keys(QT).map(t => (
              <label className="chk" key={t}><input type="checkbox" checked={cfg.questions.types.includes(t)}
                onChange={e => set('questions.types', e.target.checked ? [...cfg.questions.types, t] : cfg.questions.types.filter(x => x !== t))} /> {QT[t]}</label>
            ))}</div>
            <div className="row">
              <div><label>Per poll</label><input type="number" value={cfg.questions.perPoll} onChange={e => set('questions.perPoll', +e.target.value)} /></div>
              <div><label>Difficulty</label><select value={cfg.questions.difficulty} onChange={e => set('questions.difficulty', e.target.value)}><option>easy</option><option>medium</option><option>hard</option></select></div>
              <div><label>Provider</label><select value={cfg.questions.provider} onChange={e => set('questions.provider', e.target.value)}><option value="anthropic">Claude</option><option value="openai">OpenAI</option><option value="google">Gemini</option></select></div>
            </div>
            <label className="chk" style={{marginTop:10}}><input type="checkbox" checked={cfg.questions.autoGenerate} onChange={e => set('questions.autoGenerate', e.target.checked)} /> Auto-generate</label>
            <label className="chk"><input type="checkbox" checked={cfg.questions.requireApproval} onChange={e => set('questions.requireApproval', e.target.checked)} /> Require approval</label>
          </div>
          <button className="btn" onClick={applyConfig}>Apply config</button>
        </>
      )}

      {tab === 'live' && (
        <>
          {cue && <div className="cue">📊 LAUNCH CUE — co-host, click Launch in Zoom now (poll at min {cue.pollMin}): {cue.question}</div>}
          <div className="card">
            <h3>Meeting clock</h3>
            <div className="clock">{fmt(clock)}</div>
            <small>Next polls at minute {cfg.meeting.pollMinutes.join(', ')}</small>
          </div>
          {snap.dueEvents.length > 0 && (
            <div className="card"><h3>Due — awaiting trigger</h3>
              {snap.dueEvents.map(d => (
                <div className="due" key={d.key}><span>{d.kind} (min {d.meta.pollMin ?? d.meta.breakMin})</span>
                  <button className="btn amber sm" onClick={() => emit('event:trigger', { key: d.key })}>Trigger now</button></div>
              ))}
            </div>
          )}
          <div className="card">
            <h3>Manual actions</h3>
            <div className="row">
              <button className="btn ghost" onClick={() => emit('event:manual', { kind: 'headsup' })}>Send heads-up (#7)</button>
              <button className="btn ghost" onClick={() => emit('event:manual', { kind: 'nudge' })}>Send wrap-up to speaker (#4/#9)</button>
              <button className="btn ghost" onClick={() => emit('event:manual', { kind: 'countdown' })}>Start countdown (#8)</button>
              <button className="btn ghost" onClick={() => emit('event:manual', { kind: 'poll' })}>Go poll now</button>
            </div>
          </div>
          <div className="card">
            <h3>Active speakers · tick points (#4)</h3>
            {Object.entries(snap.speakers).length === 0 && <small>No transcript yet.</small>}
            {Object.entries(snap.speakers).map(([id, sp]) => (
              <div className={'spk' + (id === snap.currentSpeakerId ? ' active' : '')} key={id}>
                <div>
                  <b>{sp.name}</b> {id === snap.currentSpeakerId && <span className="pill run">speaking</span>}
                  <div><small>{Math.round(sp.talkMs/60000)} min talk time</small></div>
                  <ul className="ticks">{(sp.tickPoints||[]).map((t,i)=><li key={i}>{t}</li>)}</ul>
                </div>
                <button className="btn sm ghost" onClick={() => emit('event:manual', { kind: 'nudge' })}>Send wrap-up</button>
              </div>
            ))}
          </div>
          <div className="card"><h3>Activity log</h3><div className="log">{snap.log.map((l,i)=><div key={i}>{new Date(l.t).toLocaleTimeString()} — {l.msg}</div>)}</div></div>
        </>
      )}

      {tab === 'questions' && (
        <>
          <div className="card"><h3>Question queue</h3>
            <button className="btn sm" onClick={() => emit('questions:generate')}>Generate from transcript</button>
            <div style={{marginTop:14}}>
              {snap.queue.length === 0 && <small>Queue empty. Generate, or let auto-generate fill it as the transcript grows.</small>}
              {snap.queue.map(q => (
                <div className="q" key={q.id}>
                  <div className="meta">{QT[q.type] || q.type} · <span className="pill">{q.status}</span></div>
                  <input value={q.question} onChange={e => emit('questions:update', { id: q.id, patch: { question: e.target.value } })} />
                  {(q.options||[]).length>0 && <div style={{marginTop:8}}><small>Options: {q.options.map((o,i)=> (i===q.correctIndex?`✓ ${o}`:o)).join('  |  ')}</small></div>}
                  <div style={{marginTop:10, display:'flex', gap:8}}>
                    {q.status !== 'approved' && <button className="btn green sm" onClick={() => emit('questions:update', { id: q.id, patch: { status: 'approved' } })}>Approve</button>}
                    <button className="btn red sm ghost" onClick={() => emit('questions:remove', { id: q.id })}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
