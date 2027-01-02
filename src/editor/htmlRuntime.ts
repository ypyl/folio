// The lazy half of the HTML view (open-html-files-in-app): everything that
// imports `@ypyl/openhtml`. `HtmlView` imports this module dynamically only
// when an HTML file first opens, so the entry bundle and the offline precache
// stay free of the viewer.

export { OpenhtmlViewer } from '@ypyl/openhtml'
