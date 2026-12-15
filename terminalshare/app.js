import {archive,walk} from './tar.js'
const $ = selector => document.querySelector(selector)
const relay = ['localhost','127.0.0.1'].includes(location.hostname) ? `http://127.0.0.1:${sessionStorage.localPort || 8787}` : 'https://terminalshare.terminalshare.workers.dev'
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
const state = text => $('#state').textContent = '● ' + text
const drop = $('#drop')
drop.onclick = () => $('#pick').click()
$('#pick').onchange = e => share(e.target.files[0])
$('#folder').onclick = () => $('#directory').click()
$('#directory').onchange = e => {
  const entries = Array.from(e.target.files,file=>({file,path:file.webkitRelativePath}))
  e.target.value = ''
  prepareFolder(entries)
}
async function prepareFolder(entries) {
  state('READING FOLDER')
  drop.disabled = $('#folder').disabled = $('#receiveMode').disabled = true
  try {
    const folder = archive(await entries)
    await share(folder,true)
  } catch (error) {
    state('IDLE')
    $('#hint').textContent = `Folder unavailable: ${error.message}`
    drop.disabled = $('#folder').disabled = $('#receiveMode').disabled = false
  }
}
window.ondragover = e => { e.preventDefault(); drop.classList.add('over') }
window.ondragleave = () => drop.classList.remove('over')
window.ondrop = e => {
  e.preventDefault()
  drop.classList.remove('over')
  if (drop.disabled || drop.hidden || $('#sending').hidden) return
  if (e.dataTransfer.files.length !== 1) {
    $('#hint').textContent = 'Drop one file or folder at a time.'
    return
  }
  const entry = e.dataTransfer.items[0]?.webkitGetAsEntry?.()
  if (entry?.isDirectory) prepareFolder(walk(entry))
  else share(e.dataTransfer.files[0])
}

async function share(file,folder=false) {
  if (!file) return
  $('#receiveMode').disabled = true
  drop.hidden = true
  $('#folder').hidden = $('#folderInfo').hidden = true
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
    const suffix = folder ? `&archive=${encodeURIComponent(name)}` : ''
    const ws = socket = new WebSocket(`${relay.replace(/^http/,'ws')}/send?key=${secret}&size=${file.size}${suffix}`)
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

function largeCommand(base,folder=false) {
  // Quote the path once and restrict the URL component to safe filename characters.
  const source = folder
    ? `d='/path/to/folder'; d=$(cd -- "$d" && pwd -P); test "$d" != /; b=\${d##*/}; f=$(mktemp); trap 'rm -f -- "$f"' EXIT; tar -cf "$f" -C "$(dirname "$d")" "./$b"; b="$b.tar"`
    : `f='/path/to/file'; b=\${f##*/}`
  return `(set -eo pipefail; ${source}; n=$(wc -c < "$f"); n=$((n+0)); b=\${b//[^a-zA-Z0-9_.-]/_}; for ((i=0; i<n || i==0; i+=8388608)); do dd if="$f" bs=1048576 skip=$((i/1048576)) count=8 | curl -fsS -X PUT --data-binary @- "${base}/$n/$i/$b"; done)`
}

$('#receiveMode').onclick = async () => {
  $('#sending').hidden = true
  $('#receivePanel').hidden = false
  $('#sendMode').setAttribute('aria-pressed','false')
  $('#receiveMode').setAttribute('aria-pressed','true')
  $('#receiveMode').disabled = true
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)))
  const base = `${relay}/r/${id}`
  const status = $('#incoming'), bar = $('#inProgress'), command = $('#command')
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.title = 'Incoming download'
  document.body.append(frame)
  let ws, retry, stopped = false, delay = 500, started = 0, current
  function update() {
    const folder = $('#remoteFolder').checked
    $('#placeholder').textContent = folder ? '/path/to/folder' : '/path/to/file'
    $('#largeOption').hidden = folder
    $('#folderNote').hidden = !folder
    command.value = folder || $('#large').checked ? largeCommand(base,folder) : `curl -fgS -T '/path/to/file' '${base}/0/0/'`
    command.rows = folder ? 12 : $('#large').checked ? 9 : 4
    $('#copyCommand').textContent = 'Copy command'
  }
  $('#large').onchange = update
  $('#remoteFolder').onchange = update
  $('#copyCommand').onclick = async () => {
    try {
      await navigator.clipboard.writeText(command.value)
      $('#copyCommand').textContent = 'Copied!'
    } catch { command.select() }
  }
  $('#sendMode').onclick = () => {
    stopped = true
    clearTimeout(retry)
    ws?.close()
    location.reload()
  }
  $('#cancel').onclick = () => {
    if (current && ws.readyState === WebSocket.OPEN) ws.send(`cancel:${current.token}`)
  }
  function finish(done) {
    if (!current) return
    const item = document.createElement('li')
    item.textContent = `${done ? 'Received' : 'Interrupted'}: ${current.name}`
    $('#history').prepend(item)
    current = null
    status.textContent = 'Ready to receive'
    $('#cancel').hidden = bar.hidden = true
    $('#received').textContent = ''
  }
  function connect() {
    ws = new WebSocket(`${relay.replace(/^http/,'ws')}/receive?repeat=1&key=${secret}`)
    ws.onopen = () => {
      delay = 500
      status.textContent = 'Ready to receive'
      $('#options').hidden = false
    }
    ws.onclose = () => {
      if (stopped) return
      finish(false)
      status.textContent = 'Offline. Reconnecting with the same command…'
      retry = setTimeout(connect,delay)
      delay = Math.min(30000,delay*2)
    }
    ws.onmessage = message
  }
  function message({data}) {
    const m = JSON.parse(data)
    if ('done' in m) return finish(m.done)
    if ('name' in m) {
      current = m
      $('#cancel').hidden = false
      status.textContent = `Receiving ${m.name}`
      bar.max = m.size || 1
      bar.value = 0
      bar.hidden = false
      started = performance.now()
      frame.src = `${relay}/take/${secret}?file=${m.token}`
    } else {
      bar.value = m.received
      const rate = m.received * 1000 / Math.max(performance.now()-started,1)
      $('#received').textContent = `${Math.floor(100*bar.position)}% · ${(rate/1048576).toFixed(1)} MiB/s · ${Math.ceil((bar.max-m.received)/rate)} s left`
    }
  }
  update()
  connect()
}
