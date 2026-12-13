## synthetic-data test: write_gos_arrow() writes uncompressed IPC (gOS JS reader cannot decode LZ4/ZSTD batches)
suppressMessages(library(arrow))
.d <- tryCatch(dirname(normalizePath(sys.frame(1)$ofile)), error = function(e) NULL)
if (is.null(.d)) .d <- dirname(normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1])))
source(file.path(.d, "write_arrow.R"))
## first record batch's Message flatbuffer: RecordBatch field 3 (compression) must be absent
batch_compressed <- function(path) {
  b <- readBin(path, "raw", file.info(path)$size)
  i32 <- function(o) readBin(b[(o + 1):(o + 4)], "integer", size = 4, endian = "little")
  u16 <- function(o) readBin(b[(o + 1):(o + 2)], "integer", size = 2, signed = FALSE, endian = "little")
  field <- function(base, tpos, idx) { vt <- tpos - i32(base + tpos); if (4 + 2 * idx >= u16(base + vt)) return(NA)
    fo <- u16(base + vt + 4 + 2 * idx); if (fo == 0) NA else tpos + fo }
  pos <- 8
  repeat {
    if (i32(pos) == -1L) { len <- i32(pos + 4); pos <- pos + 8 } else { len <- i32(pos); pos <- pos + 4 }
    stopifnot(len > 0)
    root <- i32(pos); ht <- field(pos, root, 1); htype <- if (is.na(ht)) 0L else as.integer(b[pos + ht + 1])
    bl <- field(pos, root, 3); blen <- if (is.na(bl)) 0 else i32(pos + bl)   # body < 2 GB in tests
    if (htype == 3L) { h <- field(pos, root, 2); hpos <- h + i32(pos + h); return(!is.na(field(pos, hpos, 3))) }
    pos <- pos + len + blen
  }
}
tab <- arrow_table(data.frame(x = as.numeric(1:20000), y = rep(0.5, 20000), color = rep(1, 20000)))
f1 <- tempfile(fileext = ".arrow"); f2 <- tempfile(fileext = ".arrow")
write_gos_arrow(tab, f1)
stopifnot(!batch_compressed(f1))
stopifnot(all.equal(as.data.frame(read_ipc_file(f1)), as.data.frame(tab)))
if (codec_is_available("lz4")) {   # control: the checker detects the R default (LZ4)
  write_ipc_file(tab, f2); stopifnot(batch_compressed(f2))
}
cat("ok\n")
