// Loads PDF.js and tells it where its background worker file is.
// `?url` makes Vite copy the worker into dist/assets and give us its address.
import * as pdfjsLib from 'pdfjs-dist/build/pdf.js';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export default pdfjsLib;
