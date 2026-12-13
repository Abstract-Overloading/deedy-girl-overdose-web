import { useState } from 'react'
import { useEnv } from './context'
import { ui, type AlbumEntry } from './content'
import { albumFolders, loadCollection, packCount, rememberPictures } from './engine/album'
import { Panel } from './windows'
import { Picture } from './Social'
import { effect } from './sound'
import './styles/album.css'

function Entries({ items, unlocked }: { items: AlbumEntry[]; unlocked?: Set<string> }) {
  const { content: c } = useEnv()
  return <div className="album-entries">
    {items.map(({ file, title }, i) => {
      const visible = c.pictures[file] && (title === 'Credits' || !unlocked || unlocked.has(file))
      return <div key={i}>
        {visible ? <Picture id={file} /> :
          <img className="unseen" src={ui('icon_no_image')} alt={c.pictures[file] ? '未收集' : '本地无配图'} />}
        <span>{title}</span>
      </div>
    })}
  </div>
}

export function Album() {
  const { content: c } = useEnv()
  const [index, choose] = useState(-1)
  const collection = loadCollection()
  const folders = albumFolders(c)
  const folder = folders[index]
  if (folder) return <div className="album">
    <button className="album-back" onClick={() => choose(-1)} aria-label="返回文件夹">
      <img src={ui('return')} alt="" />{folder.label}
    </button>
    <Entries items={folder.entries} unlocked={folder.number ? undefined : new Set(collection.images)} />
  </div>

  return <div className="album-folders">
    {folders.map(({ label, number }, i) => {
      const locked = !!number && !collection.folders.includes(number)
      return <button key={i} onClick={() => choose(i)} disabled={locked}>
        <img src={ui('icon_desktop_folder_' + (locked ? 'zip' : 'open1'))} alt="" />
        <span>{label}</span>
      </button>
    })}
  </div>
}

export function Reward() {
  const { content: c } = useEnv()
  const [selected, choose] = useState(0)
  const [failed, fail] = useState(false)
  const packs = albumFolders(c).filter(f => f.number)
  const taken = loadCollection().folders
  if (selected < 0 || (!selected && taken.length === packCount)) return null
  if (selected) return <Panel title={c.text.Start_Menu_MyPicture + ' / ' + selected} width={1400} height={894}
    y={40} z={6} className="bonus" onClose={() => choose(-1)}>
    <div className="album">
      <button className="retro" onClick={() => choose(-1)}>继续 ▶</button>
      {failed && <div role="alert">浏览器未能保存图片收集记录</div>}
      <Entries items={packs[selected - 1].entries} />
    </div>
  </Panel>

  return <Panel title={c.text.Start_Menu_MyPicture} className="choose-zip" width={1174} height={276} x={100} y={672} z={2}>
    <div className="zip-grid">
      {packs.map(pack => <button key={pack.number} disabled={taken.includes(pack.number)}
        aria-label={'压缩包 ' + pack.number} onClick={() => {
          try { rememberPictures(pack.entries.map(row => row.file).filter(file => c.pictures[file]), pack.number) }
          catch { fail(true) }
          choose(pack.number)
          effect('tweet_load')
        }}>
        <img src={ui('icon_desktop_folder_zip')} alt="" />
        <span>{pack.number}</span>
      </button>)}
    </div>
  </Panel>
}

