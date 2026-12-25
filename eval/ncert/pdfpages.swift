// Renders chosen PDF pages to PNG and writes each page's embedded text (ground truth for OCR).
// usage: swift pdfpages.swift <in.pdf> <outprefix> <page> [page...]   (pages are 1-based)
import PDFKit
import AppKit
let a = CommandLine.arguments
guard a.count > 3, let doc = PDFDocument(url: URL(fileURLWithPath: a[1])) else { print("usage / cannot open"); exit(1) }
print("pages:", doc.pageCount)
for p in a[3...] {
  guard let n = Int(p), n >= 1, n <= doc.pageCount, let page = doc.page(at: n - 1) else { continue }
  let box = page.bounds(for: .mediaBox)
  let scale: CGFloat = 1600 / max(box.width, box.height)
  let img = page.thumbnail(of: NSSize(width: box.width * scale, height: box.height * scale), for: .mediaBox)
  guard let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { continue }
  try! png.write(to: URL(fileURLWithPath: "\(a[2])-p\(n).png"))
  try! (page.string ?? "").write(toFile: "\(a[2])-p\(n).txt", atomically: true, encoding: .utf8)
  print("page", n, Int(box.width), "x", Int(box.height), "text chars", (page.string ?? "").count)
}
