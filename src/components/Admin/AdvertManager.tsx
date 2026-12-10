import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { useTheme } from '../../contexts/ThemeContext';
import { cn } from '../../lib/utils';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Crop,
  Eye,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Maximize2,
  Megaphone,
  Monitor,
  Move,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  ADVERT_IMAGE_PRESET_SPECS,
  AdvertAnchorPreset,
  AdvertAspectRatio,
  AdvertCarouselConfig,
  AdvertCarouselTransitionEffect,
  AdvertDisplayEffect,
  AdvertFormat,
  AdvertImageConfig,
  AdvertImageSizePreset,
  AdvertPositionCoords,
  AdvertRecord,
  AdvertSchedulingUnit,
  AdvertSlide,
  AdvertStatus,
  AdvertStyleTemplate,
  CAROUSEL_STANDARD_HEIGHT,
  CAROUSEL_STANDARD_WIDTH,
  DEFAULT_ADVERT_CAROUSEL_CONFIG,
  DEFAULT_ADVERT_IMAGE_CONFIG,
  DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG,
  anchorToCoords,
  buildPostUploadAdvertRecord,
  buildPublishedPublicAdvertsList,
  buildSanitizedAdvertPayload,
  buildTargetedStatusUpdateList,
  clampPositionCoords,
  collectAdvertMediaRefs,
  computeSchedulingIntervalMs,
  inspectCarouselImageDimensions,
  normalizeAdvertRecord,
  normalizeImageConfig,
  resolveCarouselImageConfig,
  sanitizeFirestoreValue,
  upsertAdvertRecordInList,
  validateAdvertRecordForSave,
} from '../../types/advert';
import {
  AdvertUploadError,
  type AdvertUploadStage,
  type UploadedAdvertMediaResult,
  deleteUnusedAdvertAsset,
  uploadAdvertImage,
  validateAdvertImageFile,
  validateAdvertImageUrl,
} from '../../services/advertMediaService';
import {
  AdvertImageFrame,
  FloatingAdvertCard,
  InAppCarouselBanner,
} from '../AdvertRenderer';
import { CarouselImageEditor } from './CarouselImageEditor';

interface AdvertManagerProps {
  adverts: any[];
  isAdvertsLoading: boolean;
  canAct: (module: 'cadverts', action: 'view' | 'create' | 'edit' | 'delete' | 'manage') => boolean;
}

const ANCHOR_GRID: Array<{ key: AdvertAnchorPreset; label: string }> = [
  { key: 'top-left', label: 'TL' },
  { key: 'top-center', label: 'TC' },
  { key: 'top-right', label: 'TR' },
  { key: 'center-left', label: 'CL' },
  { key: 'center', label: 'C' },
  { key: 'center-right', label: 'CR' },
  { key: 'bottom-left', label: 'BL' },
  { key: 'bottom-center', label: 'BC' },
  { key: 'bottom-right', label: 'BR' },
];

function createEmptyAdvertDraft(): AdvertRecord {
  return normalizeAdvertRecord({
    id: `adv_${Date.now().toString(36)}`,
    format: 'floating',
    status: 'published',
    active: true,
    title: '',
    message: '',
    ctaText: 'Explore Now',
    redirectLink: '',
    styleTemplate: 'glass',
    displayEffect: 'scale',
    size: 'medium',
    width: '',
    height: '',
    position: 'bottom-right',
    popupType: 'floating-corner',
    desktopPosition: anchorToCoords('bottom-right'),
    mobilePosition: anchorToCoords('bottom-center'),
    imageUrl: '',
    imageConfig: DEFAULT_ADVERT_IMAGE_CONFIG(),
    slides: [],
    carousel: DEFAULT_ADVERT_CAROUSEL_CONFIG(),
    scheduling: {
      type: 'every-refresh',
      intervalMinutes: 30,
      startDate: '',
      endDate: '',
    },
    pageTargeting: {
      type: 'all',
      customPath: '',
    },
  });
}

export default function AdvertManager({
  adverts,
  isAdvertsLoading,
  canAct,
}: AdvertManagerProps) {
  const { isDark, isLight } = useTheme();
  const [adminCatalogAdverts, setAdminCatalogAdverts] = useState<any[] | null>(null);
  const canViewAdverts = canAct('cadverts', 'view');

  useEffect(() => {
    if (!canViewAdverts) {
      setAdminCatalogAdverts(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'settings', 'adverts_admin'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data()?.adverts)) {
          setAdminCatalogAdverts(snap.data()!.adverts);
        } else {
          setAdminCatalogAdverts(null);
        }
      },
      (err) => {
        console.warn('Admin adverts catalog sync warning:', err?.message || err);
      }
    );
    return () => unsub();
  }, [canViewAdverts]);

  const effectiveAdverts = useMemo(
    () => (adminCatalogAdverts !== null ? adminCatalogAdverts : adverts || []),
    [adminCatalogAdverts, adverts]
  );

  const normalizedAdverts = useMemo(
    () => effectiveAdverts.map(normalizeAdvertRecord),
    [effectiveAdverts]
  );

  const [draft, setDraft] = useState<AdvertRecord>(createEmptyAdvertDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalRefsBeforeEdit, setOriginalRefsBeforeEdit] = useState<
    Array<{ url: string; storagePath: string }>
  >([]);
  const [statusFilter, setStatusFilter] = useState<'all' | AdvertStatus>('all');
  const [isSaving, setIsSaving] = useState(false);

  // Preview Controls
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'match' | 'dark' | 'light'>('match');
  const [effectReplayKey, setEffectReplayKey] = useState(0);
  const [carouselPreviewTrigger, setCarouselPreviewTrigger] = useState(0);
  const desktopStageRef = useRef<HTMLDivElement>(null);
  const mobileStageRef = useRef<HTMLDivElement>(null);

  // Image Source & Editor State
  const [selectedSlideIndex, setSelectedSlideIndex] = useState(0);
  const [urlInput, setUrlInput] = useState('');
  const [isValidatingUrl, setIsValidatingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlVerifiedInfo, setUrlVerifiedInfo] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState<AdvertUploadStage | null>(null);
  const [failedUploadInfo, setFailedUploadInfo] = useState<{
    files: File[];
    replaceActive: boolean;
  } | null>(null);
  const [pendingFirestoreSync, setPendingFirestoreSync] = useState<{
    advertId: string;
    errorMessage: string;
    uploadedAssets: UploadedAdvertMediaResult[];
  } | null>(null);
  const [isRetryingFirestoreSync, setIsRetryingFirestoreSync] = useState(false);
  const [storageFallbackNotice, setStorageFallbackNotice] = useState<string | null>(null);
  const [togglingCampaignId, setTogglingCampaignId] = useState<string | null>(null);
  const [isDragOverUpload, setIsDragOverUpload] = useState(false);
  const [showImageEditor, setShowImageEditor] = useState(false);
  const isUploadingLockRef = useRef(false);
  const latestDraftRef = useRef<AdvertRecord>(draft);
  latestDraftRef.current = draft;
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const unsavedUploadedAssetsRef = useRef<Array<{ url: string; storagePath: string }>>([]);
  const singleFileInputRef = useRef<HTMLInputElement>(null);
  const multiSlideFileInputRef = useRef<HTMLInputElement>(null);

  const effectivePreviewDark =
    previewTheme === 'match' ? isDark : previewTheme === 'dark';

  const canCreateOrEdit = editingId ? canAct('cadverts', 'edit') : canAct('cadverts', 'create');

  // Active image config pointer (either floating imageConfig or active carousel slide's imageConfig)
  const activeSlide =
    draft.format === 'carousel'
      ? draft.slides[selectedSlideIndex] || null
      : null;

  const activeImageConfig: AdvertImageConfig =
    draft.format === 'carousel'
      ? activeSlide?.image || DEFAULT_ADVERT_IMAGE_CONFIG()
      : draft.imageConfig;

  const updateDraft = (updater: (prev: AdvertRecord) => AdvertRecord) => {
    setDraft((prev) => updater(prev));
  };

  const updateActiveImageConfig = (
    updater: (img: AdvertImageConfig) => AdvertImageConfig
  ) => {
    updateDraft((prev) => {
      if (prev.format === 'carousel') {
        const slides = [...prev.slides];
        if (!slides[selectedSlideIndex]) return prev;
        slides[selectedSlideIndex] = {
          ...slides[selectedSlideIndex],
          image: updater(slides[selectedSlideIndex].image),
        };
        return { ...prev, slides };
      }
      const nextImg = updater(prev.imageConfig);
      return {
        ...prev,
        imageConfig: nextImg,
        imageUrl: nextImg.url,
      };
    });
  };

  const cleanupUnsavedDraftAssets = async (existingList?: any[]) => {
    const staleRefs = [...unsavedUploadedAssetsRef.current];
    unsavedUploadedAssetsRef.current = [];
    if (staleRefs.length === 0) return;
    const activeReferenceList = existingList || effectiveAdverts;
    for (const refItem of staleRefs) {
      await deleteUnusedAdvertAsset(refItem, activeReferenceList);
    }
  };

  const handleCancelUpload = () => {
    uploadAbortControllerRef.current?.abort();
  };

  const handleResetForm = (options?: { skipCleanup?: boolean } | any) => {
    const skipCleanup = Boolean(
      options && typeof options === 'object' && 'skipCleanup' in options && options.skipCleanup === true
    );
    uploadAbortControllerRef.current?.abort();
    if (!skipCleanup) {
      void cleanupUnsavedDraftAssets();
    } else {
      unsavedUploadedAssetsRef.current = [];
    }
    setEditingId(null);
    setOriginalRefsBeforeEdit([]);
    setDraft(createEmptyAdvertDraft());
    setSelectedSlideIndex(0);
    setUrlInput('');
    setUrlError(null);
    setUrlVerifiedInfo(null);
    setFailedUploadInfo(null);
    setPendingFirestoreSync(null);
    setStorageFallbackNotice(null);
    setUploadProgress(null);
    setUploadStage(null);
    setShowImageEditor(false);
  };

  const handleSelectEditAdvert = (adv: AdvertRecord) => {
    uploadAbortControllerRef.current?.abort();
    void cleanupUnsavedDraftAssets();
    const normalized = normalizeAdvertRecord(adv);
    setEditingId(normalized.id);
    setOriginalRefsBeforeEdit(collectAdvertMediaRefs(normalized));
    setDraft(normalized);
    setSelectedSlideIndex(0);
    setUrlInput(
      normalized.format === 'carousel'
        ? normalized.slides[0]?.image?.url || ''
        : normalized.imageConfig?.url || normalized.imageUrl || ''
    );
    setUrlError(null);
    setUrlVerifiedInfo(null);
    setFailedUploadInfo(null);
    setPendingFirestoreSync(null);
    setStorageFallbackNotice(null);
    setUploadProgress(null);
    setUploadStage(null);
    setShowImageEditor(normalized.format === 'carousel');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const loadAuthoritativeAdvertsList = async (): Promise<any[]> => {
    const adminRef = doc(db, 'settings', 'adverts_admin');
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists() && Array.isArray(adminSnap.data()?.adverts)) {
      return adminSnap.data()!.adverts;
    }
    const publicRef = doc(db, 'settings', 'adverts');
    const publicSnap = await getDoc(publicRef);
    if (publicSnap.exists() && Array.isArray(publicSnap.data()?.adverts)) {
      return publicSnap.data()!.adverts;
    }
    return effectiveAdverts;
  };

  const persistAdvertsCatalogToFirestore = async (
    nextList: any[],
    updatedAtIso?: string
  ): Promise<any[]> => {
    const stamp = updatedAtIso || new Date().toISOString();
    const sanitizedFull = sanitizeFirestoreValue(nextList);
    const adminPayload = sanitizeFirestoreValue({
      adverts: sanitizedFull,
      updatedAt: stamp,
    });
    await setDoc(doc(db, 'settings', 'adverts_admin'), adminPayload, { merge: false });

    const publicPayload = sanitizeFirestoreValue({
      adverts: buildPublishedPublicAdvertsList(sanitizedFull),
      updatedAt: stamp,
    });
    await setDoc(doc(db, 'settings', 'adverts'), publicPayload, { merge: false });

    return sanitizedFull;
  };

  const persistAdvertRecordToFirestore = async (
    recordToSave: Record<string, any>
  ): Promise<any[]> => {
    const existingRaw = await loadAuthoritativeAdvertsList();
    const nextList = upsertAdvertRecordInList(existingRaw, recordToSave);
    return persistAdvertsCatalogToFirestore(
      nextList,
      recordToSave.updatedAt || new Date().toISOString()
    );
  };

  const clearPersistedAssetRefs = (persistedUrls: string[]) => {
    const urlSet = new Set(persistedUrls);
    unsavedUploadedAssetsRef.current = unsavedUploadedAssetsRef.current.filter(
      (item) => !urlSet.has(item.url)
    );
  };

  // Handle single or multi-file image uploads (Storage upload followed by required Firestore persistence)
  const processUploadedFiles = async (fileList: FileList | File[]) => {
    if (!canCreateOrEdit) {
      toast.error('You do not have permission to modify adverts.');
      return;
    }
    if (isUploadingLockRef.current) {
      toast.info('An image upload is already in progress.');
      return;
    }
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const currentFormat = latestDraftRef.current.format;
    const targetFiles = currentFormat === 'carousel' ? files : [files[0]];
    const targetAdvertId = editingId || latestDraftRef.current.id;

    const abortController = new AbortController();
    uploadAbortControllerRef.current = abortController;
    isUploadingLockRef.current = true;
    setIsUploadingImage(true);
    setUploadProgress(4);
    setUploadStage('validating');
    setFailedUploadInfo(null);
    setUrlError(null);
    setUrlVerifiedInfo(null);

    try {
      const uploadedResults: UploadedAdvertMediaResult[] = [];

      const totalCount = targetFiles.length;
      for (let i = 0; i < totalCount; i++) {
        const file = targetFiles[i];
        const check = validateAdvertImageFile(file);
        if (!check.valid) {
          throw new AdvertUploadError(check.error || 'Unsupported file.', 'invalid_file', false);
        }
        const uploaded = await uploadAdvertImage(targetAdvertId, file, {
          allowServerFallback: currentFormat !== 'carousel',
          signal: abortController.signal,
          onProgress: (pct, stage) => {
            const overall = Math.round(((i + pct / 100) / totalCount) * 92);
            setUploadProgress(Math.min(92, Math.max(4, overall)));
            setUploadStage(stage);
          },
        });
        unsavedUploadedAssetsRef.current.push({
          url: uploaded.downloadURL,
          storagePath: uploaded.storagePath,
        });
        uploadedResults.push(uploaded);
      }

      const { nextDraft, nextSelectedSlideIndex, firestoreRecord } = buildPostUploadAdvertRecord({
        draft: latestDraftRef.current,
        editingId,
        uploadedMedia: uploadedResults,
        mode: 'append',
        activeSlideIndex: selectedSlideIndex,
        updatedByUid: auth.currentUser?.uid,
        updatedByEmail: auth.currentUser?.email || undefined,
      });

      setDraft(nextDraft);
      latestDraftRef.current = nextDraft;
      if (nextDraft.format === 'carousel') {
        setSelectedSlideIndex(nextSelectedSlideIndex);
      }
      const last = uploadedResults[uploadedResults.length - 1];
      setUrlInput(last.downloadURL);

      const fallbackResults = uploadedResults.filter((r) => r.backend === 'server_storage');
      const fallbackWarning =
        fallbackResults.length > 0
          ? fallbackResults[0].storageFallbackReason ||
            'Firebase Storage bucket was unavailable; image stored on server fallback storage.'
          : null;

      setUploadProgress(96);
      setUploadStage('verifying');

      try {
        await persistAdvertRecordToFirestore(firestoreRecord);
      } catch (fsErr: any) {
        const fsMsg = fsErr?.message || 'Firestore write rejected or offline.';
        setPendingFirestoreSync({
          advertId: String(firestoreRecord.id),
          errorMessage: fsMsg,
          uploadedAssets: uploadedResults,
        });
        if (fallbackWarning) {
          setStorageFallbackNotice(fallbackWarning);
        }
        setUrlError(
          `Image uploaded (${last.width}×${last.height}), but saving campaign metadata to Firestore failed: ${fsMsg}. Use "Retry Save to Database" below without re-uploading.`
        );
        toast.error('Image uploaded, but saving to Firestore failed. Retry database save below.');
        return;
      }

      setUploadProgress(100);
      setUploadStage('done');
      clearPersistedAssetRefs(uploadedResults.map((r) => r.downloadURL));
      if (!editingId) {
        setEditingId(String(firestoreRecord.id));
      }
      setOriginalRefsBeforeEdit(collectAdvertMediaRefs(firestoreRecord));
      setPendingFirestoreSync(null);
      setFailedUploadInfo(null);

      if (fallbackWarning) {
        setStorageFallbackNotice(
          `${fallbackWarning} Media was served via fallback server storage instead of Firebase Storage.`
        );
        toast.warning(
          uploadedResults.length > 1
            ? `${uploadedResults.length} images saved via server fallback (Firebase Storage unavailable).`
            : 'Image saved via server fallback (Firebase Storage unavailable).'
        );
      } else {
        setStorageFallbackNotice(null);
        toast.success(
          uploadedResults.length > 1
            ? `${uploadedResults.length} banner images uploaded and saved to Firestore.`
            : 'Banner image uploaded and saved to Firestore.'
        );
      }

      if (nextDraft.format === 'floating') {
        setUrlVerifiedInfo(`Uploaded & saved (${last.width}×${last.height})`);
      } else {
        const dimStatus = inspectCarouselImageDimensions(last.width, last.height);
        setUrlVerifiedInfo(
          uploadedResults.length > 1
            ? `Saved ${uploadedResults.length} slides to Firestore (latest: ${last.width}×${last.height} — ${dimStatus.headline})`
            : `Uploaded & saved (${last.width}×${last.height} — ${dimStatus.headline})`
        );
      }
    } catch (err: any) {
      if (err instanceof AdvertUploadError && err.code === 'storage/canceled') {
        setUrlError(null);
        setFailedUploadInfo(null);
        toast.info('Image upload canceled.');
      } else {
        const msg = err?.message || 'Image upload failed. Please try again.';
        const canRetry = !(err instanceof AdvertUploadError) || err.retryable;
        setUrlError(msg);
        setFailedUploadInfo(canRetry ? { files: targetFiles, replaceActive: false } : null);
        toast.error(msg);
      }
    } finally {
      uploadAbortControllerRef.current = null;
      isUploadingLockRef.current = false;
      setIsUploadingImage(false);
      setUploadProgress(null);
      setUploadStage(null);
    }
  };

  // Replace current carousel slide's image via file (Storage upload followed by Firestore persistence)
  const handleReplaceActiveSlideFile = async (file: File) => {
    if (!canCreateOrEdit) return;
    if (isUploadingLockRef.current) {
      toast.info('An image upload is already in progress.');
      return;
    }
    const check = validateAdvertImageFile(file);
    if (!check.valid) {
      toast.error(check.error || 'Unsupported file.');
      setUrlError(check.error || 'Unsupported file.');
      return;
    }

    const previousSlideUrl = activeImageConfig.url;
    const previousSlidePath = activeImageConfig.storagePath;
    const targetAdvertId = editingId || latestDraftRef.current.id;

    const abortController = new AbortController();
    uploadAbortControllerRef.current = abortController;
    isUploadingLockRef.current = true;
    setIsUploadingImage(true);
    setUploadProgress(4);
    setUploadStage('validating');
    setFailedUploadInfo(null);
    setUrlError(null);
    setUrlVerifiedInfo(null);

    try {
      const currentFormat = latestDraftRef.current.format;
      const uploaded = await uploadAdvertImage(targetAdvertId, file, {
        allowServerFallback: currentFormat !== 'carousel',
        signal: abortController.signal,
        onProgress: (pct, stage) => {
          setUploadProgress(Math.min(92, pct));
          setUploadStage(stage);
        },
      });
      unsavedUploadedAssetsRef.current.push({
        url: uploaded.downloadURL,
        storagePath: uploaded.storagePath,
      });

      const { nextDraft, firestoreRecord } = buildPostUploadAdvertRecord({
        draft: latestDraftRef.current,
        editingId,
        uploadedMedia: [uploaded],
        mode: 'replace-active',
        activeSlideIndex: selectedSlideIndex,
        updatedByUid: auth.currentUser?.uid,
        updatedByEmail: auth.currentUser?.email || undefined,
      });

      setDraft(nextDraft);
      latestDraftRef.current = nextDraft;
      setUrlInput(uploaded.downloadURL);

      const fallbackWarning =
        uploaded.backend === 'server_storage'
          ? uploaded.storageFallbackReason ||
            'Firebase Storage bucket was unavailable; image stored on server fallback storage.'
          : null;

      setUploadProgress(96);
      setUploadStage('verifying');

      let nextList: any[];
      try {
        nextList = await persistAdvertRecordToFirestore(firestoreRecord);
      } catch (fsErr: any) {
        const fsMsg = fsErr?.message || 'Firestore write rejected or offline.';
        setPendingFirestoreSync({
          advertId: String(firestoreRecord.id),
          errorMessage: fsMsg,
          uploadedAssets: [uploaded],
        });
        if (fallbackWarning) {
          setStorageFallbackNotice(fallbackWarning);
        }
        setUrlError(
          `Replacement image uploaded (${uploaded.width}×${uploaded.height}), but saving to Firestore failed: ${fsMsg}. Use "Retry Save to Database" below without re-uploading.`
        );
        toast.error('Image uploaded, but saving to Firestore failed. Retry database save below.');
        return;
      }

      setUploadProgress(100);
      setUploadStage('done');
      clearPersistedAssetRefs([uploaded.downloadURL]);
      if (!editingId) {
        setEditingId(String(firestoreRecord.id));
      }
      setOriginalRefsBeforeEdit(collectAdvertMediaRefs(firestoreRecord));
      if (previousSlideUrl || previousSlidePath) {
        void deleteUnusedAdvertAsset(
          { url: previousSlideUrl, storagePath: previousSlidePath },
          nextList
        );
      }

      setPendingFirestoreSync(null);
      setFailedUploadInfo(null);

      const replaceDimStatus = inspectCarouselImageDimensions(uploaded.width, uploaded.height);
      setUrlVerifiedInfo(
        nextDraft.format === 'carousel'
          ? `Replaced & saved (${uploaded.width}×${uploaded.height} — ${replaceDimStatus.headline})`
          : `Replaced & saved (${uploaded.width}×${uploaded.height})`
      );

      if (fallbackWarning) {
        setStorageFallbackNotice(
          `${fallbackWarning} Replacement saved via fallback server storage instead of Firebase Storage.`
        );
        toast.warning('Slide image saved via server fallback (Firebase Storage unavailable).');
      } else {
        setStorageFallbackNotice(null);
        toast.success('Slide image replaced and saved to Firestore.');
      }
    } catch (err: any) {
      if (err instanceof AdvertUploadError && err.code === 'storage/canceled') {
        setUrlError(null);
        setFailedUploadInfo(null);
        toast.info('Slide upload canceled.');
      } else {
        const msg = err?.message || 'Could not replace slide image.';
        const canRetry = !(err instanceof AdvertUploadError) || err.retryable;
        setUrlError(msg);
        setFailedUploadInfo(canRetry ? { files: [file], replaceActive: true } : null);
        toast.error(msg);
      }
    } finally {
      uploadAbortControllerRef.current = null;
      isUploadingLockRef.current = false;
      setIsUploadingImage(false);
      setUploadProgress(null);
      setUploadStage(null);
    }
  };

  const handleRetryFirestoreSync = async () => {
    if (!pendingFirestoreSync || isRetryingFirestoreSync || isUploadingLockRef.current) return;
    setIsRetryingFirestoreSync(true);
    try {
      const currentDraft = latestDraftRef.current;
      const nowIso = new Date().toISOString();
      const targetId = editingId || pendingFirestoreSync.advertId || currentDraft.id;
      const targetStatus: AdvertStatus = editingId ? currentDraft.status : 'draft';
      const candidateRecord = normalizeAdvertRecord({
        ...currentDraft,
        id: targetId,
        status: targetStatus,
        active: targetStatus === 'published',
        imageUrl:
          currentDraft.format === 'floating'
            ? currentDraft.imageConfig.url
            : currentDraft.slides[0]?.image?.url || '',
        createdAt: currentDraft.createdAt || nowIso,
        updatedAt: nowIso,
      });
      const firestoreRecord = buildSanitizedAdvertPayload(candidateRecord, {
        updatedByUid: auth.currentUser?.uid,
        updatedByEmail: auth.currentUser?.email || undefined,
      });

      await persistAdvertRecordToFirestore(firestoreRecord);

      clearPersistedAssetRefs(pendingFirestoreSync.uploadedAssets.map((a) => a.downloadURL));
      if (!editingId) {
        setEditingId(String(firestoreRecord.id));
      }
      setOriginalRefsBeforeEdit(collectAdvertMediaRefs(firestoreRecord));
      setDraft(candidateRecord);
      setPendingFirestoreSync(null);
      setUrlError(null);
      setUrlVerifiedInfo('Synced existing uploaded media to Firestore without re-uploading.');
      toast.success('Banner images saved to Firestore.');
    } catch (err: any) {
      const fsMsg = err?.message || 'Firestore write failed.';
      setPendingFirestoreSync((prev) => (prev ? { ...prev, errorMessage: fsMsg } : null));
      setUrlError(
        `Database retry failed: ${fsMsg}. Your uploaded files are preserved — retry saving when connection/permissions recover.`
      );
      toast.error('Database save retry failed: ' + fsMsg);
    } finally {
      setIsRetryingFirestoreSync(false);
    }
  };

  const handleRetryFailedUpload = () => {
    if (!failedUploadInfo || isUploadingLockRef.current) return;
    if (failedUploadInfo.replaceActive && failedUploadInfo.files[0]) {
      void handleReplaceActiveSlideFile(failedUploadInfo.files[0]);
    } else {
      void processUploadedFiles(failedUploadInfo.files);
    }
  };

  const handleApplyExternalUrl = async (mode: 'replace-active' | 'add-slide' = 'replace-active') => {
    if (!canCreateOrEdit) return;
    setUrlError(null);
    setUrlVerifiedInfo(null);
    setFailedUploadInfo(null);
    setIsValidatingUrl(true);

    try {
      const result = await validateAdvertImageUrl(urlInput);
      if (!result.valid) {
        setUrlError(result.error || 'Invalid image URL.');
        toast.error(result.error || 'Could not validate image URL.');
        return;
      }

      const buildExternalImageConfig = (base: AdvertImageConfig): AdvertImageConfig => {
        const cleanBase =
          draft.format === 'carousel' ? DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG() : base;
        const {
          storagePath: _sp,
          fileName: _fn,
          contentType: _ct,
          mimeType: _mt,
          fileSize: _fs,
          naturalWidth: _nw,
          naturalHeight: _nh,
          ...rest
        } = cleanBase;
        const next: Record<string, any> = {
          ...rest,
          sourceType: 'url',
          url: result.url,
          originalUrl: result.originalUrl,
          cropRect: { x: 0, y: 0, width: 100, height: 100 },
          zoom: 1,
          panX: 0,
          panY: 0,
          focalX: 50,
          focalY: 50,
        };
        if (typeof result.width === 'number' && result.width > 0) {
          next.naturalWidth = result.width;
        }
        if (typeof result.height === 'number' && result.height > 0) {
          next.naturalHeight = result.height;
        }
        return normalizeImageConfig(next);
      };

      if (draft.format === 'floating') {
        updateDraft((prev) => ({
          ...prev,
          imageUrl: result.url,
          imageConfig: buildExternalImageConfig(prev.imageConfig),
        }));
      } else if (mode === 'add-slide' || draft.slides.length === 0) {
        updateDraft((prev) => {
          const nextSlides: AdvertSlide[] = [
            ...prev.slides,
            {
              id: `slide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              title: '',
              message: '',
              ctaText: '',
              redirectLink: '',
              image: buildExternalImageConfig(DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG()),
            },
          ];
          setSelectedSlideIndex(nextSlides.length - 1);
          return { ...prev, slides: nextSlides };
        });
      } else {
        updateActiveImageConfig((img) => buildExternalImageConfig(img));
      }

      setUrlInput(result.url);
      setUrlVerifiedInfo(
        result.width && result.height
          ? draft.format === 'carousel'
            ? `Verified (${result.width}×${result.height} — ${inspectCarouselImageDimensions(result.width, result.height).headline})`
            : `Verified image (${result.width}×${result.height})`
          : 'Verified image URL'
      );
      toast.success('Image URL verified and applied.');
    } finally {
      setIsValidatingUrl(false);
    }
  };

  const handleRemoveImage = () => {
    if (draft.format === 'floating') {
      updateDraft((prev) => ({
        ...prev,
        imageUrl: '',
        imageConfig: DEFAULT_ADVERT_IMAGE_CONFIG(),
      }));
      setUrlInput('');
      setUrlError(null);
      setUrlVerifiedInfo(null);
      return;
    }

    if (draft.slides.length > 0) {
      updateDraft((prev) => {
        const nextSlides = prev.slides.filter((_, idx) => idx !== selectedSlideIndex);
        const nextIdx = Math.max(0, Math.min(selectedSlideIndex, nextSlides.length - 1));
        setSelectedSlideIndex(nextIdx);
        setUrlInput(nextSlides[nextIdx]?.image?.url || '');
        return { ...prev, slides: nextSlides };
      });
      setUrlError(null);
      setUrlVerifiedInfo(null);
    }
  };

  const handleMoveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.slides.length) return;
    updateDraft((prev) => {
      const next = [...prev.slides];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return { ...prev, slides: next };
    });
    setSelectedSlideIndex(target);
  };

  const handleApplyPreset = (preset: AdvertImageSizePreset) => {
    const spec = ADVERT_IMAGE_PRESET_SPECS[preset];
    updateActiveImageConfig((img) => ({
      ...img,
      preset,
      aspectRatio: spec.aspectRatio,
    }));

    if (draft.format === 'carousel') {
      updateDraft((prev) => ({
        ...prev,
        carousel: {
          ...prev.carousel,
          desktopPreset: previewViewport === 'desktop' ? preset : prev.carousel.desktopPreset,
          mobilePreset: previewViewport === 'mobile' ? preset : prev.carousel.mobilePreset,
          desktopHeightPx:
            previewViewport === 'desktop'
              ? spec.carouselDesktopHeightPx
              : prev.carousel.desktopHeightPx,
          mobileHeightPx:
            previewViewport === 'mobile'
              ? spec.carouselMobileHeightPx
              : prev.carousel.mobileHeightPx,
        },
      }));
    }
  };

  const handleSaveCampaign = async (targetStatus: AdvertStatus) => {
    if (editingId ? !canAct('cadverts', 'edit') : !canAct('cadverts', 'create')) {
      toast.error('Permission denied for saving adverts.');
      return;
    }
    if (isUploadingImage || isUploadingLockRef.current) {
      toast.error('Please wait for the active image upload to finish before saving.');
      return;
    }

    const nowIso = new Date().toISOString();
    const candidateRecord: AdvertRecord = normalizeAdvertRecord({
      ...draft,
      id: editingId || draft.id || `adv_${Date.now().toString(36)}`,
      status: targetStatus,
      active: targetStatus === 'published',
      position: draft.desktopPosition.anchor || draft.position || 'bottom-right',
      imageUrl:
        draft.format === 'floating'
          ? draft.imageConfig.url
          : draft.slides[0]?.image?.url || '',
      createdAt: draft.createdAt || nowIso,
      updatedAt: nowIso,
    });

    const validationError = validateAdvertRecordForSave(candidateRecord, {
      isPublishing: targetStatus === 'published',
    });
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setIsSaving(true);
    try {
      const recordToSave = buildSanitizedAdvertPayload(candidateRecord, {
        updatedByUid: auth.currentUser?.uid,
        updatedByEmail: auth.currentUser?.email || undefined,
      });

      const nextList = await persistAdvertRecordToFirestore(recordToSave);

      // Remove unsaved draft tracker entries that were replaced/not included in final record, without deleting saved images
      const staleDrafts = [...unsavedUploadedAssetsRef.current];
      unsavedUploadedAssetsRef.current = [];
      for (const draftRef of staleDrafts) {
        await deleteUnusedAdvertAsset(draftRef, nextList);
      }

      // Clean up any storage files replaced/removed during editing if unused elsewhere
      if (editingId && originalRefsBeforeEdit.length > 0) {
        for (const oldRef of originalRefsBeforeEdit) {
          await deleteUnusedAdvertAsset(oldRef, nextList);
        }
      }

      setPendingFirestoreSync(null);
      setStorageFallbackNotice(null);

      toast.success(
        targetStatus === 'draft'
          ? 'Campaign saved as Draft.'
          : editingId
          ? 'Campaign updated and published.'
          : 'Campaign published.'
      );
      handleResetForm({ skipCleanup: true });
    } catch (err: any) {
      console.error('ADVERT SAVE ERROR:', err);
      toast.error('Failed to save campaign: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (adv: AdvertRecord) => {
    if (!canAct('cadverts', 'manage') && !canAct('cadverts', 'edit')) {
      toast.error('Permission denied for toggling advert status.');
      return;
    }
    if (togglingCampaignId === adv.id) return;

    setTogglingCampaignId(adv.id);
    const nextStatus: AdvertStatus = adv.status === 'published' ? 'paused' : 'published';
    const nowIso = new Date().toISOString();

    try {
      const rawList = await loadAuthoritativeAdvertsList();

      const { updatedList, found } = buildTargetedStatusUpdateList(rawList, adv.id, nextStatus, {
        updatedAt: nowIso,
        updatedByUid: auth.currentUser?.uid,
        updatedByEmail: auth.currentUser?.email || undefined,
      });

      const finalAdverts = found
        ? updatedList
        : sanitizeFirestoreValue(
            normalizedAdverts.map((a) =>
              a.id === adv.id
                ? {
                    ...a,
                    status: nextStatus,
                    active: nextStatus === 'published',
                    updatedAt: nowIso,
                    ...(auth.currentUser?.uid ? { updatedByUid: auth.currentUser.uid } : {}),
                    ...(auth.currentUser?.email ? { updatedByEmail: auth.currentUser.email } : {}),
                  }
                : a
            )
          );

      await persistAdvertsCatalogToFirestore(finalAdverts, nowIso);

      toast.success(nextStatus === 'published' ? 'Campaign activated & published.' : 'Campaign paused.');
    } catch (err: any) {
      console.error('ADVERT STATUS TOGGLE ERROR:', err);
      toast.error('Failed to toggle campaign status: ' + (err?.message || 'Unknown error'));
    } finally {
      setTogglingCampaignId((curr) => (curr === adv.id ? null : curr));
    }
  };

  const handleDeleteAdvert = async (adv: AdvertRecord) => {
    if (!canAct('cadverts', 'delete')) {
      toast.error('Permission denied for deleting adverts.');
      return;
    }
    if (!window.confirm(`Delete "${adv.title || 'this campaign'}" permanently?`)) return;

    try {
      const refsToCheck = collectAdvertMediaRefs(adv);
      const rawList = await loadAuthoritativeAdvertsList();

      const nextList = sanitizeFirestoreValue(
        rawList.filter((a: any) => String(a?.id || '') !== adv.id)
      );
      await persistAdvertsCatalogToFirestore(nextList, new Date().toISOString());

      for (const assetRef of refsToCheck) {
        await deleteUnusedAdvertAsset(assetRef, nextList);
      }

      if (editingId === adv.id) {
        handleResetForm({ skipCleanup: true });
      }
      toast.success('Campaign deleted.');
    } catch (err: any) {
      console.error('ADVERT DELETE ERROR:', err);
      toast.error('Failed to delete campaign: ' + (err?.message || 'Unknown error'));
    }
  };

  const filteredDirectory = useMemo(() => {
    if (statusFilter === 'all') return normalizedAdverts;
    return normalizedAdverts.filter((a) => a.status === statusFilter);
  }, [normalizedAdverts, statusFilter]);

  const cardSurface = isLight
    ? 'bg-white border-slate-200 shadow-sm text-slate-900'
    : 'bg-white/5 border-white/5 text-white';
  const subSurface = isLight
    ? 'bg-slate-50 border-slate-200 text-slate-800'
    : 'bg-white/[0.02] border-white/5 text-white';
  const inputSurface = isLight
    ? 'bg-white border-slate-300 text-slate-900 focus:border-emerald-600'
    : 'bg-aura-black border-white/10 text-white focus:border-aura-lime';
  const mutedText = isLight ? 'text-slate-500' : 'text-aura-muted';

  const currentViewportPos =
    previewViewport === 'mobile' ? draft.mobilePosition : draft.desktopPosition;

  const setCurrentViewportPos = (coords: AdvertPositionCoords) => {
    const clamped = clampPositionCoords(coords);
    updateDraft((prev) =>
      previewViewport === 'mobile'
        ? { ...prev, mobilePosition: clamped }
        : { ...prev, desktopPosition: clamped, position: clamped.anchor }
    );
  };

  return (
    <div className="space-y-10">
      {/* Header Banner */}
      <div
        className={cn(
          'p-6 sm:p-8 border rounded-[32px] flex flex-col md:flex-row justify-between items-start md:items-center gap-6',
          cardSurface
        )}
      >
        <div>
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-[0.2em] px-3 py-1 rounded-full border inline-block',
              isLight
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-aura-lime/10 text-aura-lime border-aura-lime/20'
            )}
          >
            Adverts Studio v2.0
          </span>
          <h2 className="text-2xl sm:text-3xl font-black font-serif italic mt-2">
            Marketing & Banner Dispatcher
          </h2>
          <p className={cn('text-xs font-bold uppercase tracking-wider mt-1', mutedText)}>
            Design non-blocking floating promos or multi-slide 1920 × 300 (6.4:1) carousel banners with live responsive preview
          </p>
        </div>

        {canAct('cadverts', 'create') && (
          <button
            type="button"
            onClick={handleResetForm}
            className={cn(
              'px-5 py-3 rounded-xl text-xs uppercase font-black tracking-widest border transition-all inline-flex items-center gap-2 cursor-pointer',
              isLight
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                : 'bg-white/5 hover:bg-white/10 text-white border-white/10'
            )}
          >
            <Plus size={14} />
            New Campaign
          </button>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: Configuration & Media Editor */}
        <div className={cn('xl:col-span-6 p-6 sm:p-8 border rounded-[32px] space-y-6', cardSurface)}>
          <div className={cn('flex items-center justify-between border-b pb-4', isLight ? 'border-slate-200' : 'border-white/5')}>
            <div className="flex items-center gap-3">
              <Megaphone className={isLight ? 'text-emerald-600' : 'text-aura-lime'} size={20} />
              <div>
                <h3 className="text-base font-black uppercase tracking-wider">
                  {editingId ? `Editing Campaign` : 'Create Campaign'}
                </h3>
                {editingId && (
                  <p className={cn('text-[10px] font-mono', mutedText)}>ID: {editingId}</p>
                )}
              </div>
            </div>
            <span
              className={cn(
                'text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border',
                draft.status === 'published'
                  ? isLight
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-aura-lime/10 text-aura-lime border-aura-lime/20'
                  : draft.status === 'draft'
                  ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                  : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
              )}
            >
              {draft.status}
            </span>
          </div>

          {/* 1. Explicit Format Selector */}
          <div className="space-y-2">
            <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
              Advertisement Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  updateDraft((prev) => ({
                    ...prev,
                    format: 'floating',
                    popupType: 'floating-corner',
                  }))
                }
                className={cn(
                  'p-4 rounded-2xl border text-left transition-all cursor-pointer',
                  draft.format === 'floating'
                    ? isLight
                      ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500'
                      : 'bg-aura-lime/10 border-aura-lime'
                    : subSurface
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5">
                    <Sparkles size={14} className={draft.format === 'floating' ? 'text-emerald-500' : ''} />
                    Format A: Floating
                  </span>
                </div>
                <p className={cn('text-[11px] leading-snug', mutedText)}>
                  Non-blocking draggable floating promo card with independent desktop & mobile placement.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  updateDraft((prev) => ({
                    ...prev,
                    format: 'carousel',
                    popupType: 'top-banner',
                  }));
                  setShowImageEditor(true);
                }}
                className={cn(
                  'p-4 rounded-2xl border text-left transition-all cursor-pointer',
                  draft.format === 'carousel'
                    ? isLight
                      ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500'
                      : 'bg-aura-lime/10 border-aura-lime'
                    : subSurface
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5">
                    <Layers size={14} className={draft.format === 'carousel' ? 'text-emerald-500' : ''} />
                    Format B: Carousel Banner
                  </span>
                </div>
                <p className={cn('text-[11px] leading-snug', mutedText)}>
                  Responsive 1920 × 300 (6.4:1) multi-slide banner cleanly positioned right below the top navigation bar.
                </p>
              </button>
            </div>
          </div>

          {/* 2. Copy & Destination */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
                  {draft.format === 'carousel' ? 'Banner Title (Optional Overlay)' : 'Advert Title *'}
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Zero-Fee Institutional Boost"
                  className={cn('w-full border rounded-2xl py-3 px-4 text-xs font-bold outline-none transition-all', inputSurface)}
                />
              </div>

              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
                  CTA Button Text {draft.format === 'carousel' ? '(Optional)' : ''}
                </label>
                <input
                  type="text"
                  value={draft.ctaText}
                  onChange={(e) => updateDraft((p) => ({ ...p, ctaText: e.target.value }))}
                  placeholder="Explore Now"
                  className={cn('w-full border rounded-2xl py-3 px-4 text-xs font-bold outline-none transition-all', inputSurface)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
                {draft.format === 'carousel' ? 'Banner Subtitle (Optional Overlay)' : 'Message Body *'}
              </label>
              <textarea
                rows={3}
                value={draft.message}
                onChange={(e) => updateDraft((p) => ({ ...p, message: e.target.value }))}
                placeholder="Write concise, clear promotional messaging..."
                className={cn('w-full border rounded-2xl py-3 px-4 text-xs font-medium outline-none transition-all resize-none', inputSurface)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
                  Redirect Link / Internal Route
                </label>
                <input
                  type="text"
                  value={draft.redirectLink}
                  onChange={(e) => updateDraft((p) => ({ ...p, redirectLink: e.target.value }))}
                  placeholder="/invest or https://..."
                  className={cn('w-full border rounded-2xl py-3 px-4 text-xs font-semibold outline-none transition-all', inputSurface)}
                />
              </div>

              {draft.format === 'floating' && (
                <div className="space-y-1.5">
                  <label className={cn('text-[10px] font-black uppercase tracking-widest ml-1 block', mutedText)}>
                    Visual Style Template
                  </label>
                  <select
                    value={draft.styleTemplate}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        styleTemplate: e.target.value as AdvertStyleTemplate,
                      }))
                    }
                    className={cn('w-full border rounded-2xl py-3 px-4 text-xs font-bold outline-none cursor-pointer', inputSurface)}
                  >
                    <option value="glass">Adaptive Glassmorphism</option>
                    <option value="minimal">Clean Minimal Card</option>
                    <option value="neon">Neon Cyber Accent</option>
                    <option value="warm">Warm Aurora Gold</option>
                    <option value="brutalist">Mono Brutalist Craft</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* 3. Media Upload, URL Verification & Image Editor */}
          <div className={cn('p-5 border rounded-3xl space-y-4', subSurface)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                  <ImageIcon size={14} className={isLight ? 'text-emerald-600' : 'text-aura-lime'} />
                  {draft.format === 'carousel'
                    ? `Carousel Banner Images (${draft.slides.length} ${draft.slides.length === 1 ? 'slide' : 'slides'})`
                    : 'Banner Image Upload & URL'}
                </h4>
                <p className={cn('text-[10px] mt-0.5', mutedText)}>
                  {draft.format === 'carousel'
                    ? 'Upload multiple PNG, JPG, JPEG, or WebP slides (up to 10 MB each · original quality preserved) or link verified image URLs'
                    : 'Upload PNG, JPG, JPEG, or WebP from your device or link a verified image URL'}
                </p>
              </div>
              {activeImageConfig.url && (
                <button
                  type="button"
                  onClick={() => setShowImageEditor((v) => !v)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1.5 cursor-pointer transition-all',
                    showImageEditor
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                  )}
                >
                  <Crop size={12} />
                  {showImageEditor
                    ? 'Hide Image Editor'
                    : draft.format === 'carousel'
                    ? 'Edit Position, Zoom & Crop'
                    : 'Crop & Resize'}
                </button>
              )}
            </div>

            {/* Standard Carousel Banner Specification Box */}
            {draft.format === 'carousel' && (
              <div
                className={cn(
                  'p-3.5 rounded-2xl border space-y-1',
                  isLight
                    ? 'bg-emerald-50/70 border-emerald-200 text-slate-800'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-slate-100'
                )}
              >
                <p className="text-[11px] font-black tracking-wide">
                  Recommended carousel banner size: {CAROUSEL_STANDARD_WIDTH} × {CAROUSEL_STANDARD_HEIGHT} pixels (6.4:1).
                </p>
                <p className={cn('text-[10px] leading-relaxed', mutedText)}>
                  Uploading at 1920 × 300 fits the carousel banner completely without unwanted cropping (unless manually adjusted). Images with different dimensions remain valid and scale proportionally inside the 6.4:1 frame.
                </p>
                <p className={cn('text-[10px] font-semibold', mutedText)}>
                  Supported formats: PNG, JPG, JPEG, WEBP · Max 10 MB upload (original quality preserved) · Unlimited slides supported
                </p>
              </div>
            )}

            {/* Carousel Slide Selector Strip */}
            {draft.format === 'carousel' && (
              <div className="space-y-3">
                <div
                  className={cn(
                    'flex flex-wrap gap-2',
                    draft.slides.length > 6 && 'max-h-48 overflow-y-auto pr-1'
                  )}
                >
                  {draft.slides.map((slide, idx) => {
                    const isSelected = idx === selectedSlideIndex;
                    const slideDim = inspectCarouselImageDimensions(
                      slide.image?.naturalWidth,
                      slide.image?.naturalHeight
                    );
                    return (
                      <div
                        key={slide.id}
                        className={cn(
                          'flex items-center gap-2 p-1.5 pr-2 rounded-xl border transition-all',
                          isSelected
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-500'
                              : 'bg-aura-lime/10 border-aura-lime'
                            : isLight
                            ? 'bg-white border-slate-200'
                            : 'bg-white/5 border-white/10'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSlideIndex(idx);
                            setUrlInput(slide.image.url || '');
                            setUrlError(null);
                            setShowImageEditor(true);
                          }}
                          className="flex items-center gap-2 cursor-pointer"
                        >
                          <AdvertImageFrame
                            imageConfig={slide.image}
                            viewport="shared"
                            className="w-16 h-5 shrink-0"
                            roundedClass="rounded-md"
                            showPlaceholderOnError
                          />
                          <div className="text-left">
                            <span className="text-[10px] font-black uppercase block leading-tight">
                              Slide {idx + 1}
                            </span>
                            {slideDim.width && slideDim.height && (
                              <span
                                className={cn(
                                  'text-[9px] font-mono block leading-tight',
                                  slideDim.isRecommended
                                    ? 'text-emerald-500'
                                    : 'text-amber-500'
                                )}
                              >
                                {slideDim.width}×{slideDim.height}
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 ml-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSlide(idx, -1)}
                            title="Move earlier"
                            className="p-1 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.slides.length - 1}
                            onClick={() => handleMoveSlide(idx, 1)}
                            title="Move later"
                            className="p-1 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateDraft((prev) => {
                                const next = prev.slides.filter((_, sIdx) => sIdx !== idx);
                                setSelectedSlideIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
                                return { ...prev, slides: next };
                              });
                            }}
                            title="Remove slide"
                            className="p-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Drag-and-Drop File Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverUpload(true);
              }}
              onDragLeave={() => setIsDragOverUpload(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOverUpload(false);
                if (e.dataTransfer.files?.length) {
                  processUploadedFiles(e.dataTransfer.files);
                }
              }}
              className={cn(
                'p-4 rounded-2xl border-2 border-dashed transition-all text-center space-y-2',
                isDragOverUpload
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : isLight
                  ? 'border-slate-300 bg-white'
                  : 'border-white/15 bg-black/30'
              )}
            >
              <input
                ref={singleFileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (draft.format === 'carousel' && activeSlide) {
                    handleReplaceActiveSlideFile(file);
                  } else {
                    processUploadedFiles([file]);
                  }
                }}
              />
              <input
                ref={multiSlideFileInputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files;
                  if (files?.length) {
                    processUploadedFiles(files);
                  }
                  e.target.value = '';
                }}
              />

              <div className="flex flex-col items-center justify-center gap-2">
                {isUploadingImage ? (
                  <div className="w-full max-w-xs space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-500">
                      <span className="inline-flex items-center gap-1.5">
                        <RefreshCw size={13} className="animate-spin" />
                        {uploadStage === 'validating'
                          ? 'Validating image...'
                          : uploadStage === 'preparing'
                          ? 'Optimizing banner...'
                          : uploadStage === 'fallback'
                          ? 'Uploading via media service...'
                          : uploadStage === 'verifying'
                          ? 'Verifying download URL...'
                          : 'Uploading to Firebase Storage...'}
                      </span>
                      <span>{uploadProgress !== null ? `${uploadProgress}%` : ''}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-emerald-500/15 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${Math.min(100, Math.max(8, uploadProgress ?? 15))}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <UploadCloud size={18} className="text-emerald-500" />
                    <span className="text-xs font-bold">
                      Drop PNG, JPG, JPEG, or WebP here
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {isUploadingImage ? (
                  <button
                    type="button"
                    onClick={handleCancelUpload}
                    className="px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-500 text-[10px] font-black uppercase tracking-wider hover:bg-red-500/25 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <X size={12} /> Cancel Upload
                  </button>
                ) : draft.format === 'carousel' ? (
                  <>
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => multiSlideFileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer"
                    >
                      {draft.slides.length === 0 ? 'Upload Carousel Banner Images' : '+ Add More Slide Images'}
                    </button>
                    {activeSlide && (
                      <button
                        type="button"
                        disabled={isUploadingImage}
                        onClick={() => singleFileInputRef.current?.click()}
                        className={cn(
                          'px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border cursor-pointer',
                          isLight
                            ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                            : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                        )}
                      >
                        Replace Slide {selectedSlideIndex + 1}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => singleFileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer"
                    >
                      {activeImageConfig.url ? 'Replace Image File' : 'Select Image from Device'}
                    </button>
                    {activeImageConfig.url && (
                      <button
                        type="button"
                        onClick={handleRemoveImage}
                        className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-red-500 text-[10px] font-black uppercase tracking-wider hover:bg-red-500/20 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* External Image URL Input + Validation */}
            <div className="space-y-2">
              <label className={cn('text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5', mutedText)}>
                <Link2 size={12} /> Or Use Image URL
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setUrlError(null);
                    setUrlVerifiedInfo(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyExternalUrl(draft.format === 'carousel' && !activeSlide ? 'add-slide' : 'replace-active');
                    }
                  }}
                  placeholder="https://example.com/banner.webp"
                  className={cn('flex-1 border rounded-xl py-2.5 px-3.5 text-xs font-semibold outline-none', inputSurface)}
                />
                {draft.format === 'carousel' ? (
                  <div className="flex gap-1.5">
                    {activeSlide && (
                      <button
                        type="button"
                        disabled={isValidatingUrl || !urlInput.trim()}
                        onClick={() => handleApplyExternalUrl('replace-active')}
                        className={cn(
                          'px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider border disabled:opacity-40 cursor-pointer whitespace-nowrap',
                          isLight
                            ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                            : 'bg-white/10 border-white/10 text-white hover:bg-white/15'
                        )}
                      >
                        {isValidatingUrl ? 'Checking...' : `Set Slide ${selectedSlideIndex + 1}`}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isValidatingUrl || !urlInput.trim()}
                      onClick={() => handleApplyExternalUrl('add-slide')}
                      className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      {isValidatingUrl ? 'Verifying...' : '+ Add URL Slide'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isValidatingUrl || !urlInput.trim()}
                    onClick={() => handleApplyExternalUrl('replace-active')}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    {isValidatingUrl ? 'Checking...' : 'Verify & Apply URL'}
                  </button>
                )}
              </div>

              {urlError && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-semibold">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{urlError}</span>
                  </div>
                  {pendingFirestoreSync && (
                    <button
                      type="button"
                      disabled={isRetryingFirestoreSync}
                      onClick={handleRetryFirestoreSync}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-40"
                    >
                      <RefreshCw size={11} className={isRetryingFirestoreSync ? 'animate-spin' : ''} />
                      {isRetryingFirestoreSync ? 'Syncing...' : 'Retry Save to Database'}
                    </button>
                  )}
                  {failedUploadInfo && !isUploadingImage && (
                    <button
                      type="button"
                      onClick={handleRetryFailedUpload}
                      className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-400 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RefreshCw size={11} /> Retry Upload
                    </button>
                  )}
                </div>
              )}

              {storageFallbackNotice && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[11px] font-semibold">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{storageFallbackNotice}</span>
                </div>
              )}

              {urlVerifiedInfo && !urlError && (
                <div className="flex items-center gap-2 p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-[11px] font-bold">
                  <CheckCircle2 size={13} />
                  <span>{urlVerifiedInfo}</span>
                </div>
              )}
            </div>

            {/* Per-Slide Optional Text Override for Carousel */}
            {draft.format === 'carousel' && activeSlide && (
              <div className={cn('p-3.5 rounded-2xl border space-y-2.5', isLight ? 'bg-white border-slate-200' : 'bg-black/25 border-white/10')}>
                <p className={cn('text-[10px] font-black uppercase tracking-widest', mutedText)}>
                  Slide {selectedSlideIndex + 1} Optional Text & Link Override
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={activeSlide.title || ''}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        slides: prev.slides.map((s, i) =>
                          i === selectedSlideIndex ? { ...s, title: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Slide title (inherits campaign if blank)"
                    className={cn('border rounded-xl py-2 px-3 text-xs font-semibold outline-none', inputSurface)}
                  />
                  <input
                    type="text"
                    value={activeSlide.redirectLink || ''}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        slides: prev.slides.map((s, i) =>
                          i === selectedSlideIndex ? { ...s, redirectLink: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Slide link (/invest, etc.)"
                    className={cn('border rounded-xl py-2 px-3 text-xs font-semibold outline-none', inputSurface)}
                  />
                </div>
              </div>
            )}

            {/* Image Size Presets & Interactive Crop / Fit Editor */}
            {activeImageConfig.url && (
              <div className="space-y-3 pt-1">
                {draft.format === 'carousel' ? (
                  <>
                    {/* Live Slide Dimension Feedback */}
                    {(() => {
                      const inspection = inspectCarouselImageDimensions(
                        activeImageConfig.naturalWidth,
                        activeImageConfig.naturalHeight
                      );
                      return (
                        <div
                          className={cn(
                            'p-3 rounded-2xl border flex items-start gap-2.5 text-xs',
                            inspection.status === 'recommended'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                              : inspection.status === 'different'
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                              : isLight
                              ? 'bg-slate-100 border-slate-300 text-slate-700'
                              : 'bg-white/5 border-white/10 text-slate-300'
                          )}
                        >
                          {inspection.status === 'recommended' ? (
                            <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle size={15} className="shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-0.5">
                            <p className="font-black uppercase tracking-wider text-[10px]">
                              {inspection.headline}
                              {inspection.width && inspection.height
                                ? ` · ${inspection.width} × ${inspection.height} px (${inspection.aspectRatio}:1)`
                                : ''}
                            </p>
                            <p className="text-[11px] font-medium leading-snug opacity-90">
                              {inspection.detail}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                          Standard Carousel Ratio
                        </label>
                        <div className={cn('w-full border rounded-xl py-2 px-3 text-xs font-bold', inputSurface)}>
                          1920 × 300 px (6.4:1 Proportional)
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                          Container Fit Mode (All Devices)
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['contain', 'cover'] as const).map((fitMode) => {
                            const resolvedFit = resolveCarouselImageConfig(activeImageConfig).objectFit;
                            return (
                              <button
                                key={fitMode}
                                type="button"
                                onClick={() =>
                                  updateActiveImageConfig((img) => {
                                    const unified = resolveCarouselImageConfig(img);
                                    const { mobileAdjust: _m, desktopAdjust: _d, ...rest } = img;
                                    return normalizeImageConfig({
                                      ...rest,
                                      preset: 'full-width',
                                      aspectRatio: '6.4:1',
                                      objectFit: fitMode,
                                      focalX: unified.focalX,
                                      focalY: unified.focalY,
                                      zoom: unified.zoom,
                                      panX: unified.panX,
                                      panY: unified.panY,
                                      cropRect: unified.cropRect,
                                    });
                                  })
                                }
                                className={cn(
                                  'py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border cursor-pointer',
                                  resolvedFit === fitMode
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : isLight
                                    ? 'bg-white border-slate-300 text-slate-700'
                                    : 'bg-white/5 border-white/10 text-white/75'
                                )}
                              >
                                {fitMode === 'contain' ? 'Fit (No Crop)' : 'Fill (Cover)'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {showImageEditor && (
                      <CarouselImageEditor
                        imageConfig={activeImageConfig}
                        slideIndex={selectedSlideIndex}
                        viewport={previewViewport}
                        isDark={isDark}
                        onViewportChange={(vp) => setPreviewViewport(vp)}
                        onChange={(nextImg) => updateActiveImageConfig(() => nextImg)}
                      />
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                        Banner Size Preset
                      </label>
                      <select
                        value={activeImageConfig.preset}
                        onChange={(e) => handleApplyPreset(e.target.value as AdvertImageSizePreset)}
                        className={cn('w-full border rounded-xl py-2 px-3 text-xs font-bold outline-none cursor-pointer', inputSurface)}
                      >
                        {Object.entries(ADVERT_IMAGE_PRESET_SPECS).map(([key, spec]) => (
                          <option key={key} value={key}>
                            {spec.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                        Container Fit Mode
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['cover', 'contain'] as const).map((fitMode) => (
                          <button
                            key={fitMode}
                            type="button"
                            onClick={() =>
                              updateActiveImageConfig((img) => ({ ...img, objectFit: fitMode }))
                            }
                            className={cn(
                              'py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border cursor-pointer',
                              activeImageConfig.objectFit === fitMode
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : isLight
                                ? 'bg-white border-slate-300 text-slate-700'
                                : 'bg-white/5 border-white/10 text-white/75'
                            )}
                          >
                            {fitMode === 'cover' ? 'Fill (Cover)' : 'Fit (Contain)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {showImageEditor && draft.format !== 'carousel' && (
                  <div className={cn('p-4 rounded-2xl border space-y-4', isLight ? 'bg-white border-slate-200' : 'bg-black/30 border-white/10')}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                        <Maximize2 size={12} /> Crop, Zoom & Focal Point
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveImageConfig((img) => ({
                            ...img,
                            zoom: 1,
                            focalX: 50,
                            focalY: 50,
                            cropRect: { x: 0, y: 0, width: 100, height: 100 },
                          }))
                        }
                        className="text-[10px] font-bold uppercase text-emerald-500 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw size={11} /> Reset Crop
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className={cn('text-[9px] font-bold uppercase', mutedText)}>
                          Aspect Ratio
                        </label>
                        <select
                          value={activeImageConfig.aspectRatio}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              aspectRatio: e.target.value as AdvertAspectRatio,
                            }))
                          }
                          className={cn('w-full border rounded-xl py-2 px-3 text-xs font-bold', inputSurface)}
                        >
                          <option value="original">Original Ratio</option>
                          <option value="21:9">21:9 Ultra-Wide</option>
                          <option value="16:9">16:9 Landscape</option>
                          <option value="4:3">4:3 Balanced</option>
                          <option value="1:1">1:1 Square</option>
                          <option value="custom">Custom Height</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className={cn('text-[9px] font-bold uppercase', mutedText)}>
                          Zoom ({activeImageConfig.zoom.toFixed(2)}×)
                        </label>
                        <input
                          type="range"
                          min="1"
                          max="2.5"
                          step="0.05"
                          value={activeImageConfig.zoom}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              zoom: parseFloat(e.target.value) || 1,
                            }))
                          }
                          className="w-full accent-emerald-600"
                        />
                      </div>
                    </div>

                    {/* Crop window coordinates */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[10px]">
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Crop X ({Math.round(activeImageConfig.cropRect?.x || 0)}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="70"
                          value={activeImageConfig.cropRect?.x || 0}
                          onChange={(e) => {
                            const x = Number(e.target.value);
                            updateActiveImageConfig((img) => {
                              const prevW = img.cropRect?.width ?? 100;
                              return {
                                ...img,
                                cropRect: {
                                  ...(img.cropRect || { x: 0, y: 0, width: 100, height: 100 }),
                                  x,
                                  width: Math.min(prevW, 100 - x),
                                },
                              };
                            });
                          }}
                          className="w-full accent-emerald-600"
                        />
                      </div>
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Crop Y ({Math.round(activeImageConfig.cropRect?.y || 0)}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="70"
                          value={activeImageConfig.cropRect?.y || 0}
                          onChange={(e) => {
                            const y = Number(e.target.value);
                            updateActiveImageConfig((img) => {
                              const prevH = img.cropRect?.height ?? 100;
                              return {
                                ...img,
                                cropRect: {
                                  ...(img.cropRect || { x: 0, y: 0, width: 100, height: 100 }),
                                  y,
                                  height: Math.min(prevH, 100 - y),
                                },
                              };
                            });
                          }}
                          className="w-full accent-emerald-600"
                        />
                      </div>
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Crop Width ({Math.round(activeImageConfig.cropRect?.width || 100)}%)
                        </label>
                        <input
                          type="range"
                          min="25"
                          max={100 - (activeImageConfig.cropRect?.x || 0)}
                          value={activeImageConfig.cropRect?.width || 100}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              cropRect: {
                                ...(img.cropRect || { x: 0, y: 0, width: 100, height: 100 }),
                                width: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-emerald-600"
                        />
                      </div>
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Crop Height ({Math.round(activeImageConfig.cropRect?.height || 100)}%)
                        </label>
                        <input
                          type="range"
                          min="25"
                          max={100 - (activeImageConfig.cropRect?.y || 0)}
                          value={activeImageConfig.cropRect?.height || 100}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              cropRect: {
                                ...(img.cropRect || { x: 0, y: 0, width: 100, height: 100 }),
                                height: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-emerald-600"
                        />
                      </div>
                    </div>

                    {/* Focal point & Custom heights */}
                    <div className="grid grid-cols-2 gap-3 text-[10px]">
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Focal X ({Math.round(activeImageConfig.focalX)}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={activeImageConfig.focalX}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              focalX: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-emerald-600"
                        />
                      </div>
                      <div>
                        <label className={cn('font-bold block mb-1', mutedText)}>
                          Focal Y ({Math.round(activeImageConfig.focalY)}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={activeImageConfig.focalY}
                          onChange={(e) =>
                            updateActiveImageConfig((img) => ({
                              ...img,
                              focalY: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-emerald-600"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Format-Specific Behavior & Responsive Sizing */}
          {draft.format === 'floating' ? (
            <div className={cn('p-5 border rounded-3xl space-y-4', subSurface)}>
              <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                <Sliders size={14} className={isLight ? 'text-emerald-600' : 'text-aura-lime'} />
                Floating Layout, Motion & Anchor ({previewViewport.toUpperCase()})
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Display Effect
                  </label>
                  <select
                    value={draft.displayEffect}
                    onChange={(e) => {
                      updateDraft((p) => ({
                        ...p,
                        displayEffect: e.target.value as AdvertDisplayEffect,
                      }));
                      setEffectReplayKey((k) => k + 1);
                    }}
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="scale">Smooth Scale</option>
                    <option value="slide">Slide Entrance</option>
                    <option value="fade">Gentle Fade</option>
                    <option value="none">Instant (No Motion)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Card Size
                  </label>
                  <select
                    value={draft.size}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        size: e.target.value as 'small' | 'medium' | 'large',
                      }))
                    }
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="small">Compact (290px)</option>
                    <option value="medium">Medium (360px)</option>
                    <option value="large">Wide (440px)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Custom Width
                  </label>
                  <input
                    type="text"
                    value={draft.width}
                    onChange={(e) => updateDraft((p) => ({ ...p, width: e.target.value }))}
                    placeholder="Auto (e.g. 340px)"
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-semibold', inputSurface)}
                  />
                </div>
              </div>

              {/* 9-Grid Quick Anchor + Reset Position */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest">
                    Quick Position Presets — Editing{' '}
                    <span className="text-emerald-500">{previewViewport}</span>
                  </p>
                  <p className={cn('text-[10px] mt-0.5', mutedText)}>
                    Click a grid point or drag the card directly inside the preview frame.
                    Current: {Math.round(currentViewportPos.xPct)}% X, {Math.round(currentViewportPos.yPct)}% Y
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="grid grid-cols-3 gap-1 w-24">
                    {ANCHOR_GRID.map((item) => {
                      const active = currentViewportPos.anchor === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setCurrentViewportPos(anchorToCoords(item.key))}
                          style={active ? { color: '#ffffff' } : undefined}
                          className={cn(
                            'h-7 rounded-md text-[9px] font-black border cursor-pointer transition-all',
                            active
                              ? 'bg-[#009e42] text-white border-[#009e42]'
                              : isLight
                              ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentViewportPos(
                        anchorToCoords(previewViewport === 'mobile' ? 'bottom-center' : 'bottom-right')
                      )
                    }
                    className={cn(
                      'px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer',
                      isLight
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                    )}
                  >
                    <RotateCcw size={11} /> Reset
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className={cn('p-5 border rounded-3xl space-y-4', subSurface)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                  <Layers size={14} className={isLight ? 'text-emerald-600' : 'text-aura-lime'} />
                  In-App Carousel Settings & Transitions
                </h4>
                <button
                  type="button"
                  onClick={() => setCarouselPreviewTrigger((n) => n + 1)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1 cursor-pointer transition-colors',
                    isLight
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                  )}
                >
                  <Play size={10} /> Preview Transition
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Auto-Slide
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, autoSlide: !p.carousel.autoSlide },
                      }))
                    }
                    className={cn(
                      'w-full py-2.5 px-3 rounded-xl border text-xs font-black uppercase cursor-pointer',
                      draft.carousel.autoSlide
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : isLight
                        ? 'bg-white border-slate-300 text-slate-700'
                        : 'bg-white/5 border-white/10 text-white/70'
                    )}
                  >
                    {draft.carousel.autoSlide ? 'Auto-Slide On' : 'Manual Only'}
                  </button>
                </div>

                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Auto Direction
                  </label>
                  <select
                    value={draft.carousel.direction}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, direction: e.target.value as 'left' | 'right' },
                      }))
                    }
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="left">Forward (Next)</option>
                    <option value="right">Reverse (Previous)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Slide Stay Interval
                  </label>
                  <select
                    value={String(draft.carousel.intervalMs)}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, intervalMs: Number(e.target.value) || 5000 },
                      }))
                    }
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="2000">Fast (2s)</option>
                    <option value="3000">Brisk (3s)</option>
                    <option value="5000">Standard (5s)</option>
                    <option value="7000">Relaxed (7s)</option>
                    <option value="10000">Slow (10s)</option>
                  </select>
                </div>
              </div>

              {/* Admin-Controlled Carousel Transition Effect & Independent Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Carousel Transition Effect
                  </label>
                  <select
                    value={draft.carousel.transitionEffect || 'slide-left'}
                    onChange={(e) => {
                      updateDraft((p) => ({
                        ...p,
                        carousel: {
                          ...p.carousel,
                          transitionEffect: e.target.value as AdvertCarouselTransitionEffect,
                        },
                      }));
                      setCarouselPreviewTrigger((n) => n + 1);
                    }}
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="slide-left">Slide Left</option>
                    <option value="slide-right">Slide Right</option>
                    <option value="slide-up">Slide Up</option>
                    <option value="slide-down">Slide Down</option>
                    <option value="fade">Fade</option>
                    <option value="zoom-in">Zoom In</option>
                    <option value="zoom-out">Zoom Out</option>
                    <option value="none">Instant (None)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={cn('text-[9px] font-black uppercase tracking-widest', mutedText)}>
                    Transition Duration ({draft.carousel.transitionDurationMs || 500}ms)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={
                        [300, 500, 700, 1000].includes(draft.carousel.transitionDurationMs || 500)
                          ? String(draft.carousel.transitionDurationMs || 500)
                          : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value === 'custom') return;
                        updateDraft((p) => ({
                          ...p,
                          carousel: {
                            ...p.carousel,
                            transitionDurationMs: Number(e.target.value) || 500,
                          },
                        }));
                        setCarouselPreviewTrigger((n) => n + 1);
                      }}
                      className={cn('flex-1 border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                    >
                      <option value="300">300ms (Snappy)</option>
                      <option value="500">500ms (Balanced)</option>
                      <option value="700">700ms (Smooth)</option>
                      <option value="1000">1000ms (Editorial)</option>
                      <option value="custom">Custom ms</option>
                    </select>
                    <input
                      type="number"
                      min={150}
                      max={3000}
                      step={50}
                      value={draft.carousel.transitionDurationMs || 500}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        const clamped = Number.isFinite(raw) ? Math.min(3000, Math.max(150, raw)) : 500;
                        updateDraft((p) => ({
                          ...p,
                          carousel: { ...p.carousel, transitionDurationMs: clamped },
                        }));
                      }}
                      aria-label="Custom transition duration in milliseconds"
                      className={cn('w-20 border rounded-xl py-2 px-2.5 text-xs font-mono text-center', inputSurface)}
                    />
                  </div>
                </div>
              </div>

              {/* Unified Responsive Aspect Ratio Readout (replaces divergent fixed pixel heights) */}
              <div
                className={cn(
                  'p-3 rounded-2xl border text-[11px] flex flex-wrap items-center justify-between gap-2',
                  isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-black/25 border-white/10 text-slate-300'
                )}
              >
                <span className="font-bold">
                  Responsive Scaling: <span className="text-emerald-500 font-black">6.4:1 (1920 × 300 px)</span>
                </span>
                <span className={cn('text-[10px]', mutedText)}>
                  Scales proportionally across mobile, tablet & desktop without cropping
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.carousel.pauseOnHover}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, pauseOnHover: e.target.checked },
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <span className="font-bold">Pause on hover / touch</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.carousel.showArrows}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, showArrows: e.target.checked },
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <span className="font-bold">Desktop & tablet arrows</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.carousel.showDots}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        carousel: { ...p.carousel, showDots: e.target.checked },
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <span className="font-bold">Slide dots</span>
                </label>
              </div>
            </div>
          )}

          {/* 5. Advertisement Display Frequency & Page Targeting */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={cn('p-4 border rounded-2xl space-y-3', subSurface)}>
              <h4 className="text-[10px] font-black uppercase tracking-widest">
                Advertisement Display Frequency
              </h4>

              {draft.format === 'carousel' ? (
                <p className={cn('text-[11px] leading-snug', mutedText)}>
                  Display frequency intervals apply only to floating popups. Carousel banners stay continuously visible while published.
                </p>
              ) : (
                <>
                  <select
                    value={draft.scheduling.type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      updateDraft((p) => ({
                        ...p,
                        scheduling: {
                          ...p.scheduling,
                          type: nextType,
                          intervalValue: p.scheduling.intervalValue || p.scheduling.intervalMinutes || 30,
                          intervalUnit: p.scheduling.intervalUnit || 'minutes',
                        },
                      }));
                    }}
                    className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
                  >
                    <option value="every-refresh">Every page refresh</option>
                    <option value="every-1h">Once every hour</option>
                    <option value="every-3h">Once every 3 hours</option>
                    <option value="every-6h">Once every 6 hours</option>
                    <option value="every-12h">Once every 12 hours</option>
                    <option value="once-daily">Once every 24 hours (once daily)</option>
                    <option value="custom-interval">Custom interval</option>
                  </select>

                  {draft.scheduling.type === 'custom-interval' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={1}
                        max={(draft.scheduling.intervalUnit || 'minutes') === 'hours' ? 720 : 1440}
                        value={draft.scheduling.intervalValue ?? draft.scheduling.intervalMinutes ?? 30}
                        onChange={(e) => {
                          const unit: AdvertSchedulingUnit =
                            draft.scheduling.intervalUnit === 'hours' ? 'hours' : 'minutes';
                          const maxBound = unit === 'hours' ? 720 : 1440;
                          const raw = parseInt(e.target.value, 10);
                          const val = Number.isFinite(raw) ? Math.min(maxBound, Math.max(1, raw)) : 1;
                          updateDraft((p) => ({
                            ...p,
                            scheduling: {
                              ...p.scheduling,
                              intervalValue: val,
                              intervalUnit: unit,
                              intervalMinutes: unit === 'hours' ? val * 60 : val,
                            },
                          }));
                        }}
                        placeholder="Value"
                        className={cn('w-full border rounded-xl py-2 px-3 text-xs font-mono', inputSurface)}
                      />
                      <select
                        value={draft.scheduling.intervalUnit || 'minutes'}
                        onChange={(e) => {
                          const nextUnit: AdvertSchedulingUnit =
                            e.target.value === 'hours' ? 'hours' : 'minutes';
                          const curVal = Math.max(
                            1,
                            draft.scheduling.intervalValue ?? draft.scheduling.intervalMinutes ?? 30
                          );
                          const clampedVal = Math.min(nextUnit === 'hours' ? 720 : 1440, curVal);
                          updateDraft((p) => ({
                            ...p,
                            scheduling: {
                              ...p.scheduling,
                              intervalUnit: nextUnit,
                              intervalValue: clampedVal,
                              intervalMinutes: nextUnit === 'hours' ? clampedVal * 60 : clampedVal,
                            },
                          }));
                        }}
                        className={cn('w-full border rounded-xl py-2 px-3 text-xs font-bold', inputSurface)}
                      >
                        <option value="minutes">Minutes</option>
                        <option value="hours">Hours</option>
                      </select>
                    </div>
                  )}

                  <p className={cn('text-[10px]', mutedText)}>
                    {(() => {
                      const ms = computeSchedulingIntervalMs(draft.scheduling);
                      if (ms <= 0) {
                        return 'Re-appears on every full page refresh once closed.';
                      }
                      const hrs = ms / (60 * 60 * 1000);
                      return hrs >= 1
                        ? `Tracked per user/browser: shown at most once every ${Number(hrs.toFixed(2))} hour(s).`
                        : `Tracked per user/browser: shown at most once every ${Math.round(ms / 60000)} minute(s).`;
                    })()}
                  </p>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  value={draft.scheduling.startDate}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      scheduling: { ...p.scheduling, startDate: e.target.value },
                    }))
                  }
                  title="Campaign Start"
                  className={cn('border rounded-xl py-2 px-2 text-[10px] font-mono', inputSurface)}
                />
                <input
                  type="datetime-local"
                  value={draft.scheduling.endDate}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      scheduling: { ...p.scheduling, endDate: e.target.value },
                    }))
                  }
                  title="Campaign End"
                  className={cn('border rounded-xl py-2 px-2 text-[10px] font-mono', inputSurface)}
                />
              </div>
            </div>

            <div className={cn('p-4 border rounded-2xl space-y-3', subSurface)}>
              <h4 className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                <Globe size={12} /> Page Targeting
              </h4>
              <select
                value={draft.pageTargeting.type}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    pageTargeting: { ...p.pageTargeting, type: e.target.value },
                  }))
                }
                className={cn('w-full border rounded-xl py-2.5 px-3 text-xs font-bold', inputSurface)}
              >
                <option value="all">All Authenticated Pages</option>
                <option value="dashboard">Home & Dashboard (/home, /dashboard)</option>
                <option value="invest">Investment Terminal (/invest)</option>
                <option value="fund">Fund & Withdraw (/fund)</option>
                <option value="rewards">Rewards & Quests (/rewards)</option>
                <option value="profile">Profile & Security (/profile)</option>
                <option value="custom">Custom Router Path</option>
              </select>

              {draft.pageTargeting.type === 'custom' && (
                <input
                  type="text"
                  value={draft.pageTargeting.customPath}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      pageTargeting: { ...p.pageTargeting, customPath: e.target.value },
                    }))
                  }
                  placeholder="/token or /markets"
                  className={cn('w-full border rounded-xl py-2 px-3 text-xs font-semibold', inputSurface)}
                />
              )}
            </div>
          </div>

          {/* 6. Save as Draft / Publish / Cancel */}
          <div className={cn('flex flex-wrap items-center justify-between gap-3 pt-4 border-t', isLight ? 'border-slate-200' : 'border-white/5')}>
            {editingId ? (
              <button
                type="button"
                onClick={() => handleResetForm()}
                className={cn(
                  'px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider border cursor-pointer',
                  isLight ? 'bg-slate-100 border-slate-300 text-slate-700' : 'bg-white/5 border-white/10 text-white'
                )}
              >
                Cancel Edit
              </button>
            ) : (
              <span className={cn('text-[10px] font-bold uppercase tracking-wider', mutedText)}>
                Changes sync live to preview on right
              </span>
            )}

            {canCreateOrEdit && (
              <div className="flex flex-wrap gap-2.5 ml-auto">
                <button
                  type="button"
                  disabled={isSaving || isUploadingImage}
                  onClick={() => handleSaveCampaign('draft')}
                  className={cn(
                    'px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40',
                    isLight
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-white/5 border-white/15 text-white hover:bg-white/10'
                  )}
                >
                  <Save size={13} />
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={isSaving || isUploadingImage}
                  onClick={() => handleSaveCampaign('published')}
                  className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-widest shadow-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <Play size={13} />
                  {isSaving ? 'Saving...' : editingId && draft.status !== 'draft' ? 'Update & Publish' : 'Publish Campaign'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Realistic CGA Trades Responsive Live Preview & Position Drag Stage */}
        <div className={cn('xl:col-span-6 p-6 sm:p-8 border rounded-[32px] space-y-5 xl:sticky xl:top-6', cardSurface)}>
          <div className={cn('flex flex-wrap items-center justify-between gap-3 border-b pb-4', isLight ? 'border-slate-200' : 'border-white/5')}>
            <div className="flex items-center gap-2.5">
              <Eye className="text-emerald-500" size={18} />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">
                  Live CGA Trades Preview
                </h3>
                <p className={cn('text-[10px]', mutedText)}>
                  {draft.format === 'floating'
                    ? `Drag the floating advert inside the ${previewViewport} frame to set exact placement`
                    : 'Carousel renders directly beneath the top navbar and pushes page content down naturally'}
                </p>
              </div>
            </div>

            {/* Viewport + Theme Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {draft.format === 'floating' ? (
                <button
                  type="button"
                  onClick={() => setEffectReplayKey((k) => k + 1)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer',
                    isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                      : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                  )}
                >
                  Replay Effect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCarouselPreviewTrigger((k) => k + 1)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer inline-flex items-center gap-1',
                    isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                      : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                  )}
                >
                  <Play size={10} /> Preview Transition
                </button>
              )}

              <div className={cn('inline-flex p-1 rounded-xl border', isLight ? 'bg-slate-100 border-slate-200' : 'bg-black/40 border-white/10')}>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={cn(
                    'px-2.5 sm:px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer transition-all',
                    previewViewport === 'desktop'
                      ? 'bg-emerald-600 text-white shadow'
                      : mutedText
                  )}
                >
                  <Monitor size={12} /> Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('tablet')}
                  className={cn(
                    'px-2.5 sm:px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer transition-all',
                    previewViewport === 'tablet'
                      ? 'bg-emerald-600 text-white shadow'
                      : mutedText
                  )}
                >
                  <Tablet size={12} /> Tablet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={cn(
                    'px-2.5 sm:px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer transition-all',
                    previewViewport === 'mobile'
                      ? 'bg-emerald-600 text-white shadow'
                      : mutedText
                  )}
                >
                  <Smartphone size={12} /> Mobile
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setPreviewTheme((t) =>
                    t === 'match' ? (isDark ? 'light' : 'dark') : t === 'dark' ? 'light' : 'dark'
                  )
                }
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer',
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-white/5 border-white/10 text-white'
                )}
              >
                {effectivePreviewDark ? 'Dark' : 'Light'}
              </button>
            </div>
          </div>

          {/* Realistic Device Frame */}
          <div className="flex justify-center">
            <div
              style={{
                backgroundColor: effectivePreviewDark ? '#050608' : '#f1f5f9',
                color: effectivePreviewDark ? '#f8fafc' : '#0f172a',
              }}
              className={cn(
                'relative overflow-hidden border transition-all duration-300 flex flex-col shadow-2xl',
                effectivePreviewDark ? 'border-white/15' : 'border-slate-300',
                previewViewport === 'mobile'
                  ? 'w-full max-w-[390px] h-[640px] rounded-[36px]'
                  : previewViewport === 'tablet'
                  ? 'w-full max-w-[768px] h-[560px] rounded-2xl'
                  : 'w-full h-[540px] rounded-2xl'
              )}
            >
              {/* Simulated Authentic CGA Trades Top Navbar */}
              <div
                style={{
                  backgroundColor: effectivePreviewDark ? 'rgba(6,8,12,0.92)' : '#ffffff',
                  borderColor: effectivePreviewDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
                }}
                className="shrink-0 h-12 px-4 border-b flex items-center justify-between z-20"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#009e42] to-emerald-400 flex items-center justify-center text-black font-black text-[10px]">
                    C
                  </div>
                  <span className="text-xs font-black tracking-tight uppercase">
                    CGA <span className="text-[#009e42]">TRADES</span>
                  </span>
                </div>

                {previewViewport === 'desktop' ? (
                  <div className="flex items-center gap-4 text-[10px] font-bold opacity-70">
                    <span className="text-[#009e42] opacity-100">Home</span>
                    <span>Dashboard</span>
                    <span>Invest</span>
                    <span>Fund</span>
                    <span>Explore</span>
                  </div>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#009e42]">
                    Live Sync
                  </span>
                )}
              </div>

              {/* Format B renders right underneath Top Navbar inside real document flow */}
              {draft.format === 'carousel' && (
                <div className="shrink-0 z-10">
                  <InAppCarouselBanner
                    advert={draft}
                    viewport={previewViewport}
                    isDark={effectivePreviewDark}
                    previewMode={true}
                    previewReplayTrigger={carouselPreviewTrigger}
                  />
                </div>
              )}

              {/* Simulated CGA Trades Dashboard Content + Floating Stage */}
              <div className="relative flex-1 overflow-y-auto p-4 space-y-3">
                {/* Simulated CGA Trades Portfolio & AI Cards */}
                <div
                  style={{
                    backgroundColor: effectivePreviewDark ? 'rgba(255,255,255,0.03)' : '#ffffff',
                    borderColor: effectivePreviewDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
                  }}
                  className="p-4 rounded-2xl border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase opacity-60">
                      Available Portfolio Equity
                    </span>
                    <span className="text-[10px] font-bold text-[#009e42]">+2.45% Today</span>
                  </div>
                  <p className="text-xl font-black font-mono">$24,850.00</p>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {['AI Bot Active', 'Yield Ledger', 'Liquidity'].map((label) => (
                      <div
                        key={label}
                        style={{
                          backgroundColor: effectivePreviewDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                        }}
                        className="p-2 rounded-xl text-[9px] font-bold opacity-75 text-center"
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 opacity-80">
                  <div
                    style={{
                      backgroundColor: effectivePreviewDark ? 'rgba(255,255,255,0.025)' : '#ffffff',
                      borderColor: effectivePreviewDark ? 'rgba(255,255,255,0.07)' : '#e2e8f0',
                    }}
                    className="p-3 rounded-2xl border h-24 space-y-1.5"
                  >
                    <div className="w-16 h-2 rounded bg-emerald-500/30" />
                    <div className="w-24 h-3 rounded bg-current opacity-15" />
                    <div className="w-full h-7 rounded-lg bg-emerald-500/10" />
                  </div>
                  <div
                    style={{
                      backgroundColor: effectivePreviewDark ? 'rgba(255,255,255,0.025)' : '#ffffff',
                      borderColor: effectivePreviewDark ? 'rgba(255,255,255,0.07)' : '#e2e8f0',
                    }}
                    className="p-3 rounded-2xl border h-24 space-y-1.5"
                  >
                    <div className="w-20 h-2 rounded bg-cyan-500/30" />
                    <div className="w-28 h-3 rounded bg-current opacity-15" />
                    <div className="w-full h-7 rounded-lg bg-cyan-500/10" />
                  </div>
                </div>

                {/* Safe Interactive Floating Stage (overlays content non-blockingly, clear of navbars) */}
                {draft.format === 'floating' && (
                  <>
                    <div
                      aria-hidden="true"
                      style={{
                        backdropFilter: 'blur(2.5px)',
                        WebkitBackdropFilter: 'blur(2.5px)',
                        backgroundColor: effectivePreviewDark
                          ? 'rgba(4, 7, 13, 0.12)'
                          : 'rgba(248, 250, 252, 0.14)',
                      }}
                      className="absolute inset-0 pointer-events-none z-20"
                    />
                    <div
                      ref={previewViewport === 'mobile' ? mobileStageRef : desktopStageRef}
                      className="absolute inset-3 pointer-events-none z-30"
                    >
                      <div
                        key={`preview-float-${previewViewport}-${effectReplayKey}`}
                        className="w-full h-full pointer-events-none"
                      >
                        <FloatingAdvertCard
                          advert={draft}
                          viewport={previewViewport === 'mobile' ? 'mobile' : 'desktop'}
                          isDark={effectivePreviewDark}
                          previewMode={true}
                          isEditingPosition={true}
                          stageRef={previewViewport === 'mobile' ? mobileStageRef : desktopStageRef}
                          onPositionChange={(vp, coords) =>
                            updateDraft((prev) =>
                              vp === 'mobile'
                                ? { ...prev, mobilePosition: coords }
                                : { ...prev, desktopPosition: coords, position: coords.anchor }
                            )
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Simulated Chatbot Floating Launcher */}
              <div
                style={{ backgroundColor: '#009e42', color: '#ffffff' }}
                className={cn(
                  'absolute right-4 w-9 h-9 rounded-full shadow-lg flex items-center justify-center text-[10px] font-black z-20 pointer-events-none',
                  previewViewport === 'mobile' ? 'bottom-16' : 'bottom-4'
                )}
              >
                AI
              </div>

              {/* Simulated Mobile Bottom Navigation Bar */}
              {previewViewport === 'mobile' && (
                <div
                  style={{
                    backgroundColor: effectivePreviewDark ? '#06080c' : '#ffffff',
                    borderColor: effectivePreviewDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
                  }}
                  className="shrink-0 h-14 border-t px-3 flex items-center justify-around text-[9px] font-bold opacity-85 z-20"
                >
                  <span className="text-[#009e42]">Home</span>
                  <span>Fund</span>
                  <span>Invest</span>
                  <span>Withdraw</span>
                  <span>Me</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Coordinate Readout for Floating Format */}
          {draft.format === 'floating' && (
            <div className={cn('p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold', subSurface)}>
              <span className="flex items-center gap-1.5">
                <Move size={12} className="text-emerald-500" />
                Desktop: {Math.round(draft.desktopPosition.xPct)}% X, {Math.round(draft.desktopPosition.yPct)}% Y ({draft.desktopPosition.anchor})
              </span>
              <span>
                Mobile: {Math.round(draft.mobilePosition.xPct)}% X, {Math.round(draft.mobilePosition.yPct)}% Y ({draft.mobilePosition.anchor})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Directory of Draft, Published, and Paused Campaigns */}
      <div className={cn('p-6 sm:p-8 border rounded-[32px] space-y-6', cardSurface)}>
        <div className={cn('flex flex-wrap items-center justify-between gap-4 border-b pb-4', isLight ? 'border-slate-200' : 'border-white/5')}>
          <div>
            <h3 className="text-base font-black uppercase tracking-wider">Campaigns Directory</h3>
            <p className={cn('text-[10px] uppercase tracking-wider mt-0.5', mutedText)}>
              {normalizedAdverts.length} Total • {normalizedAdverts.filter((a) => a.status === 'published').length} Published •{' '}
              {normalizedAdverts.filter((a) => a.status === 'draft').length} Drafts
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'published', 'draft', 'paused'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border cursor-pointer transition-all',
                  statusFilter === tab
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : isLight
                    ? 'bg-slate-100 border-slate-200 text-slate-700'
                    : 'bg-white/5 border-white/10 text-white/70'
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {isAdvertsLoading ? (
          <div className={cn('py-10 text-center text-xs font-mono animate-pulse', mutedText)}>
            LOADING ADVERT CAMPAIGNS...
          </div>
        ) : filteredDirectory.length === 0 ? (
          <div className={cn('py-10 text-center text-xs font-bold uppercase tracking-wider', mutedText)}>
            No {statusFilter === 'all' ? '' : statusFilter} campaigns found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[680px]">
              <thead>
                <tr className={cn('border-b text-[9px] font-black uppercase tracking-widest', mutedText, isLight ? 'border-slate-200' : 'border-white/5')}>
                  <th className="pb-3">Media</th>
                  <th className="pb-3">Campaign</th>
                  <th className="pb-3">Format</th>
                  <th className="pb-3">Target</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={cn('divide-y text-xs', isLight ? 'divide-slate-100' : 'divide-white/[0.04]')}>
                {filteredDirectory.map((adv) => {
                  const thumbUrl =
                    adv.format === 'carousel'
                      ? adv.slides[0]?.image?.url || adv.imageUrl
                      : adv.imageConfig?.url || adv.imageUrl;
                  return (
                    <tr key={adv.id}>
                      <td className="py-3.5 pr-3">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            referrerPolicy="no-referrer"
                            alt=""
                            className="w-12 h-9 object-cover rounded-lg border border-white/10"
                          />
                        ) : (
                          <div className={cn('w-12 h-9 rounded-lg border flex items-center justify-center', subSurface)}>
                            <ImageIcon size={14} className="opacity-40" />
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        <p className="font-bold uppercase">{adv.title || 'Untitled Banner'}</p>
                        <p className={cn('text-[11px] line-clamp-1 max-w-xs', mutedText)}>
                          {adv.message || (adv.format === 'carousel' ? `${adv.slides.length} slide(s)` : '—')}
                        </p>
                      </td>
                      <td className="py-3.5">
                        <span
                          className={cn(
                            'text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border',
                            adv.format === 'carousel'
                              ? 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20'
                              : 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                          )}
                        >
                          {adv.format === 'carousel'
                            ? `Carousel (${adv.slides.length})`
                            : 'Floating'}
                        </span>
                      </td>
                      <td className="py-3.5 font-mono text-[10px] uppercase">
                        {adv.pageTargeting?.type === 'custom'
                          ? adv.pageTargeting.customPath
                          : adv.pageTargeting?.type || 'all'}
                      </td>
                      <td className="py-3.5">
                        <button
                          type="button"
                          disabled={
                            togglingCampaignId === adv.id ||
                            (!canAct('cadverts', 'manage') && !canAct('cadverts', 'edit'))
                          }
                          onClick={() => handleToggleStatus(adv)}
                          className={cn(
                            'text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 cursor-pointer disabled:opacity-50',
                            adv.status === 'published'
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                              : adv.status === 'draft'
                              ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                              : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                          )}
                        >
                          {togglingCampaignId === adv.id ? (
                            <RefreshCw size={10} className="animate-spin" />
                          ) : adv.status === 'published' ? (
                            <Play size={10} />
                          ) : (
                            <Pause size={10} />
                          )}
                          {togglingCampaignId === adv.id ? 'updating...' : adv.status}
                        </button>
                      </td>
                      <td className="py-3.5 text-right space-x-2">
                        {canAct('cadverts', 'edit') && (
                          <button
                            type="button"
                            onClick={() => handleSelectEditAdvert(adv)}
                            className={cn(
                              'px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer',
                              isLight
                                ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                                : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                            )}
                          >
                            Edit
                          </button>
                        )}
                        {canAct('cadverts', 'delete') && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAdvert(adv)}
                            aria-label="Delete campaign"
                            className="p-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 hover:bg-red-500/20 cursor-pointer inline-flex items-center align-middle"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
