import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

type Detector = { detect: (source: ImageBitmapSource) => Promise<{ rawValue: string }[]> }

let detector: Promise<Detector> | null = null

/**
 * Barcode reader for EAN-13 (the ISBN barcode on the back of a book).
 * Chrome on Android has a native BarcodeDetector; Safari doesn't, so there we load a WebAssembly build of ZXing.
 * The ~1 MB wasm is served from our own domain (not a CDN) and only downloaded the first time someone scans.
 */
export function getBarcodeDetector(): Promise<Detector> {
  detector ??= (async () => {
    const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector
    if (Native && (await Native.getSupportedFormats()).includes('ean_13')) return new Native({ formats: ['ean_13'] })
    const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill')
    prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })
    return new BarcodeDetector({ formats: ['ean_13'] })
  })()
  return detector
}

/** Book barcodes are EAN-13 starting with 978/979 (the ISBN itself); other EAN-13 codes are prices or products. */
export const isIsbnBarcode = (code: string) => /^97[89]\d{10}$/.test(code)
