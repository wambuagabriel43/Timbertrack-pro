import React, { useState, useEffect } from 'react';
import { AuditContext, ProjectPhase, ProjectImage, User, UserRole } from '../types';
import { Upload, X, PlayCircle, Loader2, Image as ImageIcon, Megaphone, Trash2 } from 'lucide-react';
import { storage, db } from '../firebase';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { collection, addDoc, deleteDoc, query, where, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { recordAudit } from '../services/shareService';

interface ProjectGalleryProps {
  projectId: string;
  user: User;
  canEdit?: boolean;
  auditContext?: AuditContext;
}

export const ProjectGallery: React.FC<ProjectGalleryProps> = ({
  projectId,
  user,
  canEdit,
  auditContext,
}) => {
  const effectiveContext: AuditContext =
    auditContext ?? { source: 'app', actorId: user.id, actorName: user.name };
  const allowEdit = canEdit ?? user.role !== UserRole.CLIENT;

  const [filterPhase, setFilterPhase] = useState<ProjectPhase | 'ALL'>('ALL');
  const [images, setImages] = useState<ProjectImage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Real-time listener for Project Images from Firestore
  useEffect(() => {
    // Query images for this specific project
    const q = query(
      collection(db, 'project_images'), 
      where('projectId', '==', projectId)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedImages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ProjectImage[];
      
      // Sort in client to avoid needing a composite index immediately
      const sortedImages = fetchedImages.sort((a, b) => 
        new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      );

      setImages(sortedImages);
      setIsLoading(false);
    }, (error) => {
      console.error("Error fetching images:", error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [projectId]);
  
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  
  const filteredImages = filterPhase === 'ALL' 
    ? images 
    : images.filter(img => img.phase === filterPhase);

  // Upload Modal State
  const [uploadPhase, setUploadPhase] = useState<ProjectPhase>(ProjectPhase.BEFORE);
  const [uploadDesc, setUploadDesc] = useState('');
  
  // Changed to handle multiple files
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [currentUploadIndex, setCurrentUploadIndex] = useState(0);
  
  const [selectedImage, setSelectedImage] = useState<ProjectImage | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setUploadFiles(Array.from(e.target.files));
    }
  };

  const handleSetCover = async (media: ProjectImage, e: React.MouseEvent) => {
      e.stopPropagation();
      if (media.type === 'video') return;

      try {
            const projectRef = doc(db, 'projects', projectId);
            await updateDoc(projectRef, {
                thumbnail: media.url
            });
            await recordAudit({
                projectId,
                context: effectiveContext,
                action: 'update',
                entity: 'media',
                entityId: media.id,
                summary: `Set project cover image to "${media.description || 'Untitled'}"`,
                changes: [{ field: 'thumbnail', to: media.url }]
            });
            alert('Project cover updated successfully!');
          } catch (error) {
              console.error("Error updating thumbnail:", error);
              alert("Failed to update project cover.");
          }
  };

  const handleToggleMarketing = async (media: ProjectImage, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
        const imageRef = doc(db, 'project_images', media.id);
        await updateDoc(imageRef, {
            isMarketingAsset: !media.isMarketingAsset
        });
        await recordAudit({
            projectId,
            context: effectiveContext,
            action: 'update',
            entity: 'media',
            entityId: media.id,
            summary: `${media.isMarketingAsset ? 'Removed' : 'Added'} "${media.description || 'Untitled'}" ${media.isMarketingAsset ? 'from' : 'to'} marketing assets`,
            changes: [{ field: 'isMarketingAsset', from: !!media.isMarketingAsset, to: !media.isMarketingAsset }]
        });
    } catch (error) {
        console.error("Error updating marketing status:", error);
        alert("Failed to update marketing status.");
    }
};

  const handleDelete = async (media: ProjectImage, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this media? This cannot be undone.')) return;
    try {
        await deleteDoc(doc(db, 'project_images', media.id));
        await recordAudit({
            projectId,
            context: effectiveContext,
            action: 'delete',
            entity: 'media',
            entityId: media.id,
            summary: `Deleted ${media.type}: "${media.description || 'Untitled'}"`
        });
        setSelectedImage(current => (current && current.id === media.id ? null : current));
    } catch (error) {
        console.error("Error deleting media:", error);
        alert("Failed to delete media.");
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadFiles.length === 0) return;

    setIsUploading(true);
    setUploadProgress(0);
    setCurrentUploadIndex(0);

    let successCount = 0;
    const errors = [];

    // Iterate through all selected files
    for (let i = 0; i < uploadFiles.length; i++) {
        const file = uploadFiles[i];
        setCurrentUploadIndex(i + 1);
        
        try {
            const fileName = `${Date.now()}-${file.name}`;
            const storageRef = ref(storage, `project-files/${projectId}/${fileName}`);
            const uploadTask = uploadBytesResumable(storageRef, file);

            // Wrap upload in promise to await completion before starting next
            await new Promise<void>((resolve, reject) => {
                uploadTask.on('state_changed', 
                    (snapshot) => {
                        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                        setUploadProgress(progress);
                    },
                    (error) => reject(error),
                    async () => {
                        try {
                            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                            const isVideo = file.type.startsWith('video/');

                            const newMedia: Omit<ProjectImage, 'id'> = {
                                projectId,
                                url: downloadURL,
                                type: isVideo ? 'video' : 'image',
                                phase: uploadPhase,
                                uploadedBy: user.name,
                                uploadedAt: new Date().toISOString(),
                                description: uploadFiles.length > 1 ? `${uploadDesc} (${i + 1}/${uploadFiles.length})` : uploadDesc,
                                isMarketingAsset: false
                            };

                            const createdRef = await addDoc(collection(db, 'project_images'), newMedia);
                            await recordAudit({
                                projectId,
                                context: effectiveContext,
                                action: 'create',
                                entity: 'media',
                                entityId: createdRef.id,
                                summary: `Uploaded ${isVideo ? 'video' : 'photo'}: "${newMedia.description || file.name}"`
                            });

                            // Automatically set as cover if it's the first image uploaded in this batch
                            if (!isVideo && i === 0 && images.length === 0) {
                                try {
                                    const projectRef = doc(db, 'projects', projectId);
                                    await updateDoc(projectRef, { thumbnail: downloadURL });
                                } catch (updateErr) {
                                    console.warn("Could not auto-update project thumbnail:", updateErr);
                                }
                            }
                            successCount++;
                            resolve();
                        } catch (err) {
                            reject(err);
                        }
                    }
                );
            });

        } catch (error) {
            console.error(`Error uploading ${file.name}:`, error);
            errors.push(file.name);
        }
    }

    setIsUploading(false);
    
    if (errors.length === 0) {
        // All successful
        setIsUploadModalOpen(false);
        setUploadFiles([]);
        setUploadDesc('');
        setUploadProgress(0);
        setCurrentUploadIndex(0);
    } else {
        alert(`Upload completed with errors.\nSuccess: ${successCount}\nFailed: ${errors.length}\nCheck console for details.`);
        // Don't close modal so they can retry or see what happened, but reset file list or handle appropriately
        setUploadFiles([]);
    }
  };

  const PhaseBadge = ({ phase }: { phase: ProjectPhase }) => {
    const colors = {
      [ProjectPhase.BEFORE]: 'bg-slate-100 text-slate-600',
      [ProjectPhase.DESIGN]: 'bg-blue-100 text-blue-700',
      [ProjectPhase.DURING]: 'bg-amber-100 text-amber-700',
      [ProjectPhase.AFTER]: 'bg-green-100 text-green-700',
    };
    return (
      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${colors[phase]}`}>
        {phase.split(' ')[2] || phase}
      </span>
    );
  };

  if (isLoading) {
      return <div className="p-12 text-center text-slate-400">Loading gallery...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-2 sm:pb-0">
          <button 
            onClick={() => setFilterPhase('ALL')}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${filterPhase === 'ALL' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            All Media
          </button>
          {Object.values(ProjectPhase).map((phase) => (
             <button 
             key={phase}
             onClick={() => setFilterPhase(phase)}
             className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${filterPhase === phase ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
           >
             {phase.split(': ')[1]}
           </button>
          ))}
        </div>

        {allowEdit && (
          <button 
            onClick={() => setIsUploadModalOpen(true)}
            className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
          >
            <Upload size={18} />
            <span>Upload Media</span>
          </button>
        )}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredImages.length === 0 ? (
           <div className="col-span-full py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50">
             <p className="text-slate-400">No photos or videos found for this phase.</p>
             {allowEdit && (
               <button onClick={() => setIsUploadModalOpen(true)} className="text-amber-600 text-sm font-medium mt-2 hover:underline">
                  Upload New Media
               </button>
             )}
           </div>
        ) : (
          filteredImages.map((media) => (
            <div key={media.id} className="group bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition-shadow relative">
              <div className="aspect-[4/3] relative overflow-hidden bg-slate-100 flex items-center justify-center">
                {media.type === 'video' ? (
                  <video 
                    src={media.url} 
                    controls 
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img 
                    src={media.url} 
                    alt={media.description} 
                    referrerPolicy="no-referrer"
                    onClick={() => setSelectedImage(media)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 cursor-pointer"
                  />
                )}
                
                <div className="absolute top-2 left-2 z-10">
                  <PhaseBadge phase={media.phase} />
                </div>
                
                {/* Actions Overlay */}
                <div className="absolute top-2 right-2 flex gap-1 z-10">
                    {/* Marketing Toggle */}
                    <button 
                        onClick={(e) => handleToggleMarketing(media, e)}
                        className={`p-1.5 rounded-full shadow-sm transition-all ${media.isMarketingAsset ? 'bg-amber-500 text-white' : 'bg-white/90 text-slate-400 hover:text-amber-600 hover:bg-white'}`}
                        title={media.isMarketingAsset ? "Remove from Marketing" : "Select for Marketing"}
                    >
                        <Megaphone size={16} />
                    </button>

                    {/* Set Cover (Images Only) */}
                    {media.type !== 'video' && allowEdit && (
                        <button 
                            onClick={(e) => handleSetCover(media, e)}
                            className="bg-white/90 p-1.5 rounded-full text-slate-600 hover:text-amber-600 hover:bg-white opacity-0 group-hover:opacity-100 transition-all shadow-sm"
                            title="Set as Project Cover"
                        >
                            <ImageIcon size={16} />
                        </button>
                    )}

                    {/* Delete (Editors Only) */}
                    {allowEdit && (
                        <button 
                            onClick={(e) => handleDelete(media, e)}
                            className="bg-white/90 p-1.5 rounded-full text-red-500 hover:text-red-600 hover:bg-white opacity-0 group-hover:opacity-100 transition-all shadow-sm"
                            title="Delete media"
                        >
                            <Trash2 size={16} />
                        </button>
                    )}
                </div>
                
                {media.type === 'video' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="bg-black/50 p-3 rounded-full text-white">
                        <PlayCircle size={32} />
                    </div>
                  </div>
                )}
              </div>
              <div className="p-4">
                <div className="flex justify-between items-start">
                    <p className="text-sm font-medium text-slate-800 mb-1 truncate flex-1">{media.description}</p>
                    {media.isMarketingAsset && (
                        <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-bold uppercase shrink-0">
                            Marketing
                        </span>
                    )}
                </div>
                <div className="flex justify-between items-center text-xs text-slate-500 mt-1">
                  <span>{media.uploadedBy}</span>
                  <span>{new Date(media.uploadedAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Lightbox Modal */}
      {selectedImage && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/90 backdrop-blur-sm" onClick={() => setSelectedImage(null)}>
          <button 
            onClick={() => setSelectedImage(null)}
            className="absolute top-4 right-4 text-white hover:text-amber-400 transition-colors"
          >
            <X size={32} />
          </button>
          <img 
            src={selectedImage.url} 
            alt={selectedImage.description} 
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="absolute bottom-4 left-4 right-4 text-center">
            <p className="text-white font-medium text-lg drop-shadow-md">{selectedImage.description}</p>
            <p className="text-white/70 text-sm drop-shadow-md">{selectedImage.uploadedBy} • {new Date(selectedImage.uploadedAt).toLocaleDateString()}</p>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800">Upload Media</h3>
              <button 
                onClick={() => !isUploading && setIsUploadModalOpen(false)} 
                className="text-slate-400 hover:text-slate-600"
                disabled={isUploading}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleUpload} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Select Files</label>
                <input 
                  type="file" 
                  multiple
                  accept="image/*,video/*"
                  onChange={handleFileChange}
                  disabled={isUploading}
                  className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-amber-50 file:text-amber-700 hover:file:bg-amber-100"
                />
                {uploadFiles.length > 0 && (
                    <div className="mt-2 text-xs font-medium text-amber-600">
                        {uploadFiles.length} file{uploadFiles.length !== 1 ? 's' : ''} selected
                    </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Phase</label>
                <select 
                  value={uploadPhase}
                  onChange={(e) => setUploadPhase(e.target.value as ProjectPhase)}
                  disabled={isUploading}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                >
                  {Object.values(ProjectPhase).map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description (Applied to all)</label>
                <input 
                  value={uploadDesc} 
                  onChange={(e) => setUploadDesc(e.target.value)}
                  disabled={isUploading}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  placeholder="e.g. Site measurements"
                  required
                />
              </div>
              
              {/* Progress Bar */}
              {isUploading && (
                <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-500">
                        <span>Uploading {currentUploadIndex} of {uploadFiles.length}...</span>
                        <span>{Math.round(uploadProgress)}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2">
                        <div 
                            className="bg-amber-600 h-2 rounded-full transition-all duration-300"
                            style={{ width: `${uploadProgress}%` }}
                        ></div>
                    </div>
                </div>
              )}

              <div className="pt-2">
                <button 
                  type="submit" 
                  disabled={uploadFiles.length === 0 || isUploading}
                  className="w-full bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  {isUploading && <Loader2 size={18} className="animate-spin" />}
                  {isUploading ? 'Uploading...' : 'Upload All'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};