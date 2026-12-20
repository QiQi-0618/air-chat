const KEY = 'air-chat-v1';
const state = load() || { convs: [], current: null, settings: { base: '', key: '', model: '' } };

if (!state.settings) state.settings = { base: '', key: '', model: '' };

function load(){ try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } }
function save(){ localStorage.setItem(KEY, JSON.stringify(state)) }

function newConv(){
  const c = { id: Date.now().toString(36), title: '新对话', msgs: [] };
  state.convs.unshift(c); state.current = c.id; save(); render();
}

function el(tag, cls){ const e = document.createElement(tag); if (cls) e.className = cls; return e }
function esc(s){ return String(s).replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])) }

function bubble(m){
  const wrap = el('div', 'msg ' + (m.role === 'user' ? 'me' : 'you'));
  const meta = el('div', 'meta');
  meta.textContent = (m.role === 'user' ? '你' : '桉') + ' · ' +
    new Date(m.at).toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit'});
  const b = el('div', 'bub'); b.textContent = m.content;
  wrap.append(meta, b);
  return wrap;
}

function render(){
  const c = state.convs.find(x => x.id === state.current);
  const app = document.getElementById('app');
  app.innerHTML = '';

  const top = el('div', 'top');
  const brand = el('div', 'brand');
  brand.innerHTML = '<span class="dot"></span><div><small>Polaris · Air</small><h1>' +
    (c ? esc(c.title) : 'Air') + '</h1></div>';
  const actions = el('div', 'row');
  const btnNew = el('button', 'btn btn-outline'); btnNew.textContent = '＋ 新对话'; btnNew.onclick = newConv;
  const btnSet = el('button', 'btn btn-outline'); btnSet.textContent = '设置'; btnSet.onclick = openSettings;
  actions.append(btnNew, btnSet);
  top.append(brand, actions);
  app.appendChild(top);

  if (!c){
    const empty = el('div', 'empty');
    empty.textContent = '还没有对话，点右上角「＋ 新对话」开始。';
    app.appendChild(empty);
    return;
  }

  const msgs = el('div', 'msgs');
  c.msgs.forEach(m => msgs.appendChild(bubble(m)));
  app.appendChild(msgs);

  const compose = el('div', 'compose');
  const ta = el('textarea'); ta.rows = 1; ta.placeholder = '说点什么……';
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; };
  const send = el('button', 'btn btn-primary'); send.textContent = '发送';
  send.onclick = () => sendMsg(c, ta, send);
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); sendMsg(c, ta, send) } };
  compose.append(ta, send);
  app.appendChild(compose);

  msgs.scrollTop = msgs.scrollHeight;
}

async function sendMsg(c, ta, btn){
  const text = ta.value.trim(); if (!text) return;
  const s = state.settings;
  if (!s.base || !s.model){ openSettings(); return }
  c.msgs.push({ role:'user', content:text, at:Date.now() });
  c.title = c.msgs.length === 1 ? text.slice(0, 16) : c.title;
  ta.value = ''; ta.style.height = 'auto';
  const reply = { role:'assistant', content:'', at:Date.now() };
  c.msgs.push(reply); save(); render();

  btn.disabled = true;
  try {
    const res = await fetch(s.base.replace(/\/$/,'') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + s.key },
      body: JSON.stringify({ model: s.model, messages: c.msgs.slice(0,-1).map(({role,content})=>({role,content})), stream:true })
    });
    if (!res.ok){
      const detail = await res.text().catch(function(){ return '' });
      throw new Error(res.status + ' ' + detail.slice(0, 200));
    }
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
    while (true){
      const {done, value} = await reader.read(); if (done) break;
      buf += dec.decode(value, {stream:true});
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines){
        const t = line.trim(); if (!t.startsWith('data:')) continue;
        const d = t.slice(5).trim(); if (d === '[DONE]') continue;
        try { const j = JSON.parse(d); const delta = j.choices?.[0]?.delta?.content;
          if (delta){ reply.content += delta;
            const ms = document.querySelector('.msgs .msg:last-child .bub');
            if (ms) ms.textContent = reply.content; } } catch {}
      }
    }
    save(); render();
  } catch (e){
    reply.content = '（请求失败：' + e.message + '）'; save(); render();
  }
}

function openSettings(){
  const ov = el('div', 'overlay open');
  const p = el('div', 'panel');
  p.innerHTML = '<h3>设置</h3><p>填 OpenAI 兼容的接口，存在本机，不上传。</p>' +
    '<div class="fld"><label>接口地址 base URL</label><input id="s-base" placeholder="https://api.deepseek.com/v1" value="' + esc(state.settings.base) + '"></div>' +
    '<div class="fld"><label>API Key</label><input id="s-key" type="password" placeholder="sk-..." value="' + esc(state.settings.key) + '"></div>' +
    '<div class="fld"><label>模型</label><input id="s-model" placeholder="deepseek-chat" value="' + esc(state.settings.model) + '"></div>' +
    '<div class="row"><button class="btn btn-outline" id="s-cancel">取消</button><button class="btn btn-primary" id="s-ok">保存</button></div>';
  ov.appendChild(p); document.body.appendChild(ov);
  const close = () => ov.remove();
  p.querySelector('#s-cancel').onclick = close;
  p.querySelector('#s-ok').onclick = () => {
    state.settings.base = p.querySelector('#s-base').value.trim();
    state.settings.key = p.querySelector('#s-key').value.trim();
    state.settings.model = p.querySelector('#s-model').value.trim();
    save(); close(); render();
  };
}

if (!state.convs.length) newConv(); else render();
