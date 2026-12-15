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
  if (!drop.hidden && !$('#sending').hidden) share(e.dataTransfer.files[0])
}

async function share(file) {
  if (!file) return
  $('#receiveMode').disabled = true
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
  const bar = $('#panel progress')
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

function largeCommand(base) {
  // Quote the path once and restrict the URL component to safe filename characters.
  return `(set -eo pipefail; f='/path/to/file'; n=$(wc -c < "$f"); n=$((n+0)); b=\${f##*/}; b=\${b//[^a-zA-Z0-9_.-]/_}; for ((i=0; i<n || i==0; i+=8388608)); do dd if="$f" bs=1048576 skip=$((i/1048576)) count=8 | curl -fsS -X PUT --data-binary @- "${base}/$n/$i/$b"; done)`
}

$('#sendMode').onclick = () => { if ($('#sending').hidden) location.reload() }
$('#receiveMode').onclick = async () => {
  $('#sending').hidden = true
  $('#receivePanel').hidden = false
  $('#sendMode').setAttribute('aria-pressed','false')
  $('#receiveMode').setAttribute('aria-pressed','true')
  $('#receiveMode').disabled = true
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)))
  const base = `${relay}/r/${id}`
  const ws = new WebSocket(`${relay.replace(/^http/,'ws')}/receive?key=${secret}`)
  const status = $('#incoming'), bar = $('#inProgress'), command = $('#command')
  let finished = false, started = 0
  function update() {
    command.value = $('#large').checked ? largeCommand(base) : `curl -fgS -T '/path/to/file' '${base}/0/0/'`
    command.rows = $('#large').checked ? 9 : 4
    $('#copyCommand').textContent = 'Copy command'
  }
  $('#large').onchange = update
  $('#copyCommand').onclick = async () => {
    try {
      await navigator.clipboard.writeText(command.value)
      $('#copyCommand').textContent = 'Copied!'
    } catch { command.select() }
  }
  $('#cancel').onclick = () => {
    ws.close()
    location.reload()
  }
  ws.onopen = () => {
    status.textContent = 'Waiting for the remote terminal'
    update()
    $('#options').hidden = false
  }
  function finish(text) {
    finished = true
    status.textContent = text
    $('#options').hidden = bar.hidden = true
    $('#received').textContent = ''
    $('#cancel').textContent = 'New transfer'
  }
  ws.onclose = () => { if (!finished) finish('Connection lost. Start a new transfer.') }
  ws.onmessage = ({data}) => {
    const m = JSON.parse(data)
    if ('done' in m) return finish(m.done ? 'Transfer sent to your browser. Check Downloads.' : 'Transfer interrupted. Please retry.')
    if ('name' in m) {
      $('#options').hidden = true
      status.textContent = `Receiving ${m.name}`
      bar.max = m.size || 1
      bar.value = 0
      bar.hidden = false
      started = performance.now()
      const frame = document.createElement('iframe')
      frame.hidden = true
      frame.title = 'Incoming download'
      frame.src = `${relay}/take/${secret}`
      document.body.append(frame)
    } else {
      bar.value = m.received
      const rate = m.received * 1000 / Math.max(performance.now()-started,1)
      $('#received').textContent = `${Math.floor(100*bar.position)}% · ${(rate/1048576).toFixed(1)} MiB/s · ${Math.ceil((bar.max-m.received)/rate)} s left`
    }
  }
}
