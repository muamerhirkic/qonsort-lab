suppressMessages({library(qmethod); library(jsonlite)})
sets <- fromJSON('sets.json', simplifyVector=FALSE)
rotp <- function(L, p, q, deg) { t <- deg*pi/180; x <- L[,p]; y <- L[,q]; L[,p] <- cos(t)*x + sin(t)*y; L[,q] <- -sin(t)*x + cos(t)*y; L }
out <- list()
for (s in sets) {
  X <- do.call(rbind, lapply(s$X, function(r) unlist(r))); ds <- as.data.frame(t(X)); colnames(ds) <- paste0('p', seq_len(ncol(ds)))
  N <- nrow(ds); k <- 3
  for (ext in c('PCA','centroid')) for (mode in c('rot','flags','both')) {
    base <- qmethod(ds, nfactors=k, extraction=ext, rotation='varimax', silent=TRUE)
    L <- unclass(base$loa); L <- as.matrix(L)
    if (mode != 'flags') { L <- rotp(L, 1, 2, 15); L <- rotp(L, 2, 3, -25) }
    colnames(L) <- paste0('f', 1:k)
    fl <- as.matrix(qflag(L, N))
    if (mode != 'rot') { idx <- which((seq_len(nrow(fl)) - 1) %% 5 == 0); fl[idx, 1] <- !fl[idx, 1] }
    if (any(colSums(fl) == 0)) next
    r <- qzscores(ds, k, loa=L, flagged=fl, forced=TRUE)
    q <- qdc(ds, k, zsc=r$zsc, sed=r$f_char$sd_dif)
    out[[length(out)+1]] <- list(set=s$name, k=k, ext=ext, mode=mode, loa=unname(L), flag=unname(fl), zsc=unname(as.matrix(r$zsc)), fsc=unname(as.matrix(r$zsc_n)),
      dist=as.character(q$dist.and.cons), sig=unname(as.matrix(q[, grep('^sig_', names(q)), drop=FALSE])))
  }
}
write_json(out, 'r_man.json', digits=NA, auto_unbox=TRUE); cat(length(out), 'R runs\n')
