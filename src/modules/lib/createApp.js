import { createRouter } from '../router/index.js'
import { initOptimize } from '../optimize/index.js'
import { loadModels } from './model.js'
import { loadAllComponents } from './layout.js'

export function createApp({ childrens, config, root }) {
  return {
    async mount() {
      if (!root) return

      initOptimize()

      const router = createRouter({
        childrens,
        config,
        root,
      })

      document.addEventListener(
        'spa:pageLoaded',
        async () => {
          try {
            await loadModels(document, config)
            await loadAllComponents(document)
          } catch (error) {
            console.error(
              '[App] Falha ao preparar os componentes da página:',
              error
            )
          }
        }
      )

      await router.init()

      const initialRegions = [
        document.getElementById('header'),
        document.querySelector('nav'),
        root,
      ].filter(Boolean)

      await Promise.all(
        initialRegions.map((region) =>
          loadAllComponents(region)
        )
      )
    },
  }
}
