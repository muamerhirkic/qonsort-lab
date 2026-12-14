suppressMessages({library(qmethod); library(jsonlite)})
sets <- fromJSON('sets.json', simplifyVector=FALSE)
out <- list()
for (s in sets) {
  X <- do.call(rbind, lapply(s$X, function(r) unlist(r)))   # sorts x statements
  ds <- as.data.frame(t(X)); colnames(ds) <- paste0('p', seq_len(ncol(ds)))
  for (k in 2:4) for (ext in c('PCA','centroid')) for (rot in c('varimax','none')) {
    r <- tryCatch(qmethod(ds, nfactors=k, extraction=ext, rotation=rot, silent=TRUE), error=function(e) NULL)
    if (is.null(r)) next
    q <- r$qdc
    out[[length(out)+1]] <- list(set=s$name, k=k, ext=ext, rot=rot, loa=unname(as.matrix(r$loa)), flag=unname(as.matrix(r$flagged)),
      zsc=unname(as.matrix(r$zsc)), fsc=unname(as.matrix(r$zsc_n)), dist=as.character(q$dist.and.cons),
      sig=unname(as.matrix(q[, grep('^sig_', names(q)), drop=FALSE])))
  }
}
write_json(out, 'r_out.json', digits=NA, auto_unbox=TRUE)
cat(length(out), 'R runs\n')
