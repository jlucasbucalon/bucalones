import { defineConfig } from 'vite'
import path from 'path'
import { fileURLToPath } from 'url'
import { readdir, readFile } from 'node:fs/promises'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const runtimeDirectories = ['pages', 'components', 'constant']

function preserveRuntimeFiles() {
  return {
    name: 'preserve-runtime-files',
    apply: 'build',
    async generateBundle() {
      for (const directory of runtimeDirectories) {
        const sourceDirectory = path.resolve(__dirname, directory)

        const emitDirectory = async (
          currentDirectory,
          relativeDirectory = ''
        ) => {
          const entries = await readdir(currentDirectory, {
            withFileTypes: true,
          })

          for (const entry of entries) {
            const relativePath = path.posix.join(
              relativeDirectory,
              entry.name
            )
            const sourcePath = path.join(currentDirectory, entry.name)

            if (entry.isDirectory()) {
              await emitDirectory(sourcePath, relativePath)
            } else if (entry.isFile()) {
              this.emitFile({
                type: 'asset',
                fileName: path.posix.join(directory, relativePath),
                source: await readFile(sourcePath),
              })
            }
          }
        }

        await emitDirectory(sourceDirectory)
      }
    },
  }
}

export default defineConfig({
  root: '.',
  plugins: [preserveRuntimeFiles()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      '@components': path.resolve(__dirname, 'components'),
      '@pages': path.resolve(__dirname, 'pages'),
      '@assets': path.resolve(__dirname, 'constant'),
    },
  },
})
