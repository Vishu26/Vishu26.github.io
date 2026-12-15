const utf8 = new TextEncoder()
const octal = (value,width) => value.toString(8).padStart(width-1,'0')+'\0'

function header(path,size,time,type) {
  const bytes = new Uint8Array(512)
  const put = (at,text) => bytes.set(utf8.encode(text),at)
  put(0,path)
  put(100,octal(type === '5' ? 0o755 : 0o644,8)+octal(0,8)+octal(0,8))
  put(124,octal(size,12)+octal(time,12)+'        '+type)
  put(257,'ustar\0'+'00')
  put(148,octal(bytes.reduce((sum,b)=>sum+b,0),7)+' ')
  return bytes
}

// POSIX extended records count their own length in UTF-8 bytes.
function record(key,value) {
  const tail = ` ${key}=${value}\n`
  const length = utf8.encode(tail).length
  let n = length+1
  while (n !== length+String(n).length) n = length+String(n).length
  return n+tail
}

export function archive(entries) {
  if (!entries.length) throw Error('No files selected')
  const root = entries[0].path.split('/')[0]
  const parts = []
  const pad = size => new Uint8Array((512-size%512)%512)
  for (const [i,{path,file}] of entries.entries()) {
    const segments = path.split('/')
    if (segments[0] !== root || segments.some(s=>!s || s==='.' || s==='..' || /[\\:\x00-\x1f]/.test(s))) throw Error('Unsupported folder path')
    const full = file ? path : path+'/'
    const size = file?.size || 0
    const time = Math.max(0,Math.min(0o77777777777,Math.floor((file?.lastModified ?? Date.now())/1000)))
    const extended = full.length > 99 || /[^\x20-\x7e]/.test(full)
    const big = size > 0o77777777777
    if (extended || big) {
      const data = utf8.encode((extended ? record('path',full) : '')+(big ? record('size',size) : ''))
      parts.push(header(`PaxHeaders/${i}`,data.length,time,'x'),data,pad(data.length))
    }
    parts.push(header(extended ? `entry-${i}` : full,big ? 0 : size,time,file ? '0' : '5'))
    if (file) parts.push(file,pad(size))
  }
  parts.push(new Uint8Array(1024))
  // Keep files as Blob parts so the relay can request slices on demand.
  return new File(parts,root+'.tar',{type:'application/x-tar'})
}

export async function walk(entry,path=entry.name,entries=[]) {
  if (entry.isFile) {
    const file = await new Promise((resolve,reject)=>entry.file(resolve,reject))
    entries.push({path,file})
  } else {
    entries.push({path})
    const reader = entry.createReader()
    while (true) {
      const batch = await new Promise((resolve,reject)=>reader.readEntries(resolve,reject))
      if (!batch.length) break
      for (const child of batch) await walk(child,path+'/'+child.name,entries)
    }
  }
  return entries
}
