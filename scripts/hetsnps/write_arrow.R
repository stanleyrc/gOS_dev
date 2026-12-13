## Arrow IPC writer for gOS per-cell tracks. The browser reader (apache-arrow JS) cannot read compressed record
## batches ("Record batch compression not implemented"), and R arrow::write_ipc_file defaults to LZ4 when the
## codec is available, so every gOS .arrow file must be written with compression = "uncompressed".
write_gos_arrow <- function(tbl, path) {
  arrow::write_ipc_file(tbl, path, compression = "uncompressed")
  invisible(path)
}
