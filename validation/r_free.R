suppressMessages({library(qmethod);library(jsonlite)})
sets<-fromJSON('sets_free.json',simplifyVector=FALSE); out<-list()
for(s in sets){X<-do.call(rbind,lapply(s$X,unlist)); d<-as.data.frame(t(X)); colnames(d)<-paste0('p',seq_len(ncol(d))); dist<-unlist(s$dist)
 for(k in 2:4) for(ext in c('PCA','centroid')) for(rot in c('varimax','none')){
  r<-tryCatch(qmethod(d,k,extraction=ext,rotation=rot,forced=FALSE,distribution=dist,silent=TRUE),error=function(e)NULL); if(is.null(r)) next
  out[[length(out)+1]]<-list(set=s$name,k=k,ext=ext,rot=rot,loa=unname(as.matrix(unclass(r$loa))),flag=unname(as.matrix(r$flagged)),zsc=unname(as.matrix(r$zsc)),fsc=unname(as.matrix(r$zsc_n)),dist=as.character(r$qdc$dist.and.cons))}}
write_json(out,'r_free.json',digits=NA,auto_unbox=TRUE); cat(length(out),'runs\n')
