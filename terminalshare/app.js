const $ = selector => document.querySelector(selector)
const relay = ['localhost','127.0.0.1'].includes(location.hostname) ? `http://127.0.0.1:${sessionStorage.localPort || 8787}` : 'https://terminalshare.terminalshare.workers.dev'
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
const state = text => $('#state').textContent = '● ' + text
const drop = $('#drop')
drop.onclick = () => $('#pick').click()
$('#pick').onchange = e => share(e.target.files[0])
window.ondragover = e => { e.preventDefault(); drop.classList.add('over') }
window.ondragleave = () => drop.classList.remove('over')
window.ondrop = e => {
  e.preventDefault()
  drop.classList.remove('over')
  if (!drop.hidden) share(e.dataTransfer.files[0])
}

async function share(file) {
  if (!file) return
  drop.hidden = true
  $('#hint').hidden = true
  $('#panel').hidden = false
  $('#filename').textContent = file.name
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)))
  const link = `${relay}/d/${id}`
  $('#url').value = link
  const name = file.name.replace(/[^a-zA-Z0-9_.-]/g,'_').replace(/^\.+/,'_') || 'download'
  const commands = [link,`curl -fL '${link}' -o '${name}'`,`wget -O '${name}' '${link}'`]
  document.querySelectorAll('nav button').forEach((btn,i) => {
    btn.onclick = async () => {
      try { await navigator.clipboard.writeText(commands[i]); $('#note').textContent = 'Copied to clipboard' }
      catch { $('#url').value = commands[i]; $('#url').select() }
    }
  })
  let socket, retry, stopped = false, delay = 500
  const bar = $('progress')
  function idle(message) {
    state('IDLE')
    bar.hidden = true
    $('#note').textContent = message
  }
  function connect() {
    state('CONNECTING')
    const ws = socket = new WebSocket(`${relay.replace(/^http/,'ws')}/send?key=${secret}&size=${file.size}`)
    ws.onopen = () => {
      delay = 500
      $('#links').hidden = false
      idle('Waiting for a download')
    }
    ws.onmessage = ({data}) => {
      const m = JSON.parse(data)
      if ('done' in m) return idle(m.done ? 'Sent. Ready for another download.' : 'Interrupted. Ready to retry.')
      state('SENDING')
      bar.hidden = false
      bar.max = file.size
      bar.value = m.start
      $('#note').textContent = `${Math.floor(100*m.start/file.size)}% read · Sending to relay`
      const tag = new DataView(new ArrayBuffer(4))
      tag.setUint32(0,m.id)
      ws.send(new Blob([tag,file.slice(m.start,m.end)]))
    }
    ws.onclose = () => {
      if (stopped) return
      state('OFFLINE')
      bar.hidden = $('#links').hidden = true
      $('#note').textContent = 'Reconnecting with the same link…'
      retry = setTimeout(connect,delay)
      delay = Math.min(30000,delay*2)
    }
  }
  $('#stop').onclick = () => {
    stopped = true
    clearTimeout(retry)
    socket.close()
    location.reload()
  }
  connect()
}
