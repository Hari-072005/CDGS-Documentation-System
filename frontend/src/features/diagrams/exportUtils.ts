/**
 * Utilities for downloading Mermaid diagrams as SVG, PNG, or raw code.
 */

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'diagram'
}

/**
 * Downloads the diagram as a pure SVG file.
 */
export function exportSvg(svgString: string, diagramName: string = 'diagram'): void {
  if (!svgString) return

  // Ensure xmlns is present on svg tag
  let cleanSvg = svgString
  if (!cleanSvg.includes('xmlns="http://www.w3.org/2000/svg"')) {
    cleanSvg = cleanSvg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  }

  const blob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${sanitizeFilename(diagramName)}.svg`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/**
 * Renders the SVG onto a high-DPI canvas and downloads as a PNG image.
 */
export function exportPng(
  svgString: string,
  diagramName: string = 'diagram',
  scale: number = 2,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!svgString) {
      reject(new Error('No SVG content to export'))
      return
    }

    let cleanSvg = svgString
    if (!cleanSvg.includes('xmlns="http://www.w3.org/2000/svg"')) {
      cleanSvg = cleanSvg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    }

    // Parse SVG dimensions or viewBox
    const parser = new DOMParser()
    const doc = parser.parseFromString(cleanSvg, 'image/svg+xml')
    const svgEl = doc.querySelector('svg')

    if (!svgEl) {
      reject(new Error('Invalid SVG markup'))
      return
    }

    let width = parseFloat(svgEl.getAttribute('width') || '0')
    let height = parseFloat(svgEl.getAttribute('height') || '0')

    if (!width || !height) {
      const viewBox = svgEl.getAttribute('viewBox')
      if (viewBox) {
        const parts = viewBox.split(/\s+|,/).map(Number)
        if (parts.length === 4) {
          width = parts[2]
          height = parts[3]
        }
      }
    }

    if (!width || !height) {
      width = 1200
      height = 800
    }

    const svgBlob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const img = new Image()

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width * scale
        canvas.height = height * scale

        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Could not get canvas context'))
          return
        }

        // Draw dark background matching CDGS theme
        ctx.fillStyle = '#0f0f23'
        ctx.fillRect(0, 0, canvas.width, canvas.height)

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Canvas conversion to PNG failed'))
              return
            }

            const pngUrl = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = pngUrl
            a.download = `${sanitizeFilename(diagramName)}.png`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(pngUrl)
            resolve()
          },
          'image/png',
          1.0,
        )
      } catch (err) {
        URL.revokeObjectURL(url)
        reject(err)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load SVG into image for PNG rendering'))
    }

    img.src = url
  })
}

/**
 * Downloads the raw Mermaid code as a .mmd file.
 */
export function exportSourceCode(code: string, diagramName: string = 'diagram'): void {
  if (!code) return

  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${sanitizeFilename(diagramName)}.mmd`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
