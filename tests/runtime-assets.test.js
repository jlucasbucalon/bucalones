import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const runtimeFiles = [
  ['pages/home.html', 'Bem-vindo'],
  ['components/layouts/NavBar.html', 'Alternar tema'],
  ['components/models/button/theme/script.js', 'initTheme'],
  ['constant/icons/sun.svg', '<svg'],
]

for (const [file, expectedContent] of runtimeFiles) {
  test(`build includes ${file} at its runtime URL`, async () => {
    const outputPath = new URL(`../dist/${file}`, import.meta.url)
    const content = await readFile(fileURLToPath(outputPath), 'utf8')

    assert.ok(content.includes(expectedContent))
  })
}
