import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const python = '.venv/Scripts/python.exe'

function run(command, args) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', windowsHide: true })
  if (result.error) {
    console.error('无法启动 ' + command + '，请检查 README 中的导入环境。')
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

process.chdir(cwd)
if (process.platform !== 'win32') {
  console.error('目前的资源导入工具适用于 Windows。')
  process.exit(1)
}
if (!existsSync(python)) run('python', ['-m', 'venv', '.venv'])
const check = `from importlib.metadata import version
for line in open('tools/requirements.txt'):
    if line.strip():
        name, expected = line.strip().split('==')
        assert version(name) == expected`
if (spawnSync(python, ['-c', check], { cwd }).status !== 0) {
  if (spawnSync(python, ['-m', 'pip', '--version'], { cwd }).status !== 0) {
    run(python, ['-m', 'ensurepip'])
  }
  run(python, ['-m', 'pip', 'install', '-r', 'tools/requirements.txt'])
}
run(python, ['-X', 'utf8', 'tools/import_game.py', ...process.argv.slice(2)])

