import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Frown,
  HardDriveUpload,
  Mail,
  Meh,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Smile,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  authFetch,
  connectWorkspaceSession,
  getWorkspaceAccessToken,
} from '../lib/firebase.ts';
import {
  buildWhatsAppUrl,
  CUSTOMER_FEEDBACK_OPTIONS,
  PHOTO_STAGES,
  SERVICE_STATUSES,
  SPAREPART_CONDITIONS,
  type Customer,
  type CustomerFeedback,
  type Device,
  type Sparepart,
} from '../lib/types.ts';
import {
  createCalendarEvent,
  listGmailThreadsForQuery,
  sendEmailViaGmail,
  uploadPhotoToDrive,
} from '../lib/workspace-client.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { FeedbackBadge, StatusBadge, formatDateTimeId, formatRupiah } from './StatusBadge.tsx';

interface ServiceDetailData {
  order: {
    id: number;
    serviceNumber: string;
    receivedDate: string;
    completedDate: string | null;
    status: string;
    priority: string;
    accessories: string | null;
    physicalCondition: string | null;
    complaint: string;
    intakeNotes: string | null;
    assignedTechnicianName: string | null;
    followupSentAt?: string | null;
    followupBy?: string | null;
    followupMessage?: string | null;
    feedbackToken?: string | null;
    customerFeedback?: CustomerFeedback | null;
    customerFeedbackNotes?: string | null;
    customerFeedbackAt?: string | null;
  };
  customer: Customer | null;
  device: Device | null;
  diagnostics: {
    initialInspection: string | null;
    diagnosisResult: string | null;
    rootCause: string | null;
    repairAction: string | null;
    inspectedComponents: string | null;
    replacedComponentsSummary: string | null;
    technicianNotes: string | null;
    testResult: string | null;
  } | null;
  statusHistory: Array<{
    id: number;
    previousStatus: string | null;
    newStatus: string;
    changedAt: string;
    technicianName: string;
    activityNotes: string | null;
  }>;
  actions: Array<{
    id: number;
    actionType: string;
    description: string;
    technicianName: string;
    performedAt: string;
  }>;
  sparepartsUsed: Array<{
    id: number;
    sparepartId: number;
    partCode: string;
    sparepartName: string;
    category: string;
    price: number;
    quantity: number;
    condition: string;
    stockDeducted: boolean;
    isReversed: boolean;
    notes: string | null;
    recordedBy: string;
    createdAt: string;
  }>;
  photos: Array<{
    id: number;
    stage: string;
    caption: string | null;
    mimeType: string;
    dataUrl: string;
    driveFileId: string | null;
    driveWebLink: string | null;
    aiAnalysis: string | null;
    uploadedBy: string;
    createdAt: string;
  }>;
}

interface AiDiagnosisAdvice {
  probableCauses: string[];
  diagnosticSteps: string[];
  recommendedParts: string[];
  estimatedComplexity: string;
  technicianAdvice: string;
}

export function ServiceDetailView({
  serviceId,
  onBack,
  onWorkspaceTokenChange,
}: {
  serviceId: number;
  onBack: () => void;
  onWorkspaceTokenChange: (token: string | null) => void;
}) {
  const [detail, setDetail] = useState<ServiceDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    'timeline' | 'diagnosis' | 'spareparts' | 'followup' | 'workspace'
  >('timeline');

  // WhatsApp Follow-Up & Feedback state
  const [waMessage, setWaMessage] = useState('');
  const [feedbackValue, setFeedbackValue] = useState<CustomerFeedback | ''>('');
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Status Update state
  const [newStatus, setNewStatus] = useState<string>('Baru Masuk');
  const [statusNotes, setStatusNotes] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  // 10-part Diagnostics form state
  const [complaint, setComplaint] = useState('');
  const [initialInspection, setInitialInspection] = useState('');
  const [diagnosisResult, setDiagnosisResult] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [repairAction, setRepairAction] = useState('');
  const [inspectedComponents, setInspectedComponents] = useState('');
  const [replacedComponentsSummary, setReplacedComponentsSummary] = useState('');
  const [technicianNotes, setTechnicianNotes] = useState('');
  const [testResult, setTestResult] = useState('');
  const [savingSection, setSavingSection] = useState<string | null>(null);

  // AI Diagnosis Assist
  const [aiAdvice, setAiAdvice] = useState<AiDiagnosisAdvice | null>(null);
  const [loadingAiAdvice, setLoadingAiAdvice] = useState(false);

  // Photo Upload & AI
  const [photoStage, setPhotoStage] = useState<string>('Sebelum Perbaikan');
  const [photoCaption, setPhotoCaption] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [analyzingPhotoId, setAnalyzingPhotoId] = useState<number | null>(null);

  // Spareparts state
  const [catalogParts, setCatalogParts] = useState<Sparepart[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string>('');
  const [partQty, setPartQty] = useState<number>(1);
  const [partCondition, setPartCondition] = useState<string>('Diganti');
  const [partNotes, setPartNotes] = useState('');
  const [addingPart, setAddingPart] = useState(false);

  // Quick new sparepart modal
  const [showNewPartForm, setShowNewPartForm] = useState(false);
  const [newPartName, setNewPartName] = useState('');
  const [newPartCategory, setNewPartCategory] = useState('Printhead / Sparepart');
  const [newPartBrand, setNewPartBrand] = useState('');
  const [newPartStock, setNewPartStock] = useState(0);
  const [newPartPrice, setNewPartPrice] = useState(0);

  // Workspace Gmail & Calendar
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(
    getWorkspaceAccessToken(),
  );
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [gmailThreads, setGmailThreads] = useState<
    Array<{ id: string; snippet: string; subject: string; from: string; date: string }>
  >([]);
  const [calTitle, setCalTitle] = useState('');
  const [calStart, setCalStart] = useState('');
  const [calLocation, setCalLocation] = useState('');
  const [calDesc, setCalDesc] = useState('');

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'primary' | 'danger';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detailRes, partsRes] = await Promise.all([
        authFetch(`/api/services/${serviceId}`),
        authFetch('/api/spareparts'),
      ]);
      if (!detailRes.ok) {
        const err = (await detailRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal memuat detail service.');
      }
      const d = (await detailRes.json()) as ServiceDetailData;
      setDetail(d);
      setNewStatus(d.order.status);
      setComplaint(d.order.complaint || '');
      setInitialInspection(d.diagnostics?.initialInspection || '');
      setDiagnosisResult(d.diagnostics?.diagnosisResult || '');
      setRootCause(d.diagnostics?.rootCause || '');
      setRepairAction(d.diagnostics?.repairAction || '');
      setInspectedComponents(d.diagnostics?.inspectedComponents || '');
      setReplacedComponentsSummary(d.diagnostics?.replacedComponentsSummary || '');
      setTechnicianNotes(d.diagnostics?.technicianNotes || '');
      setTestResult(d.diagnostics?.testResult || '');

      setEmailTo(d.customer?.email || '');
      setEmailSubject(
        `Update Service ${d.order.serviceNumber} — ${d.device?.brand || ''} ${d.device?.model || ''}`,
      );
      setEmailBody(
        `Halo ${d.customer?.name || 'Customer'},\n\nBerikut informasi terbaru untuk unit service Anda:\n- Nomor Service: ${d.order.serviceNumber}\n- Unit: ${d.device?.deviceType || ''} ${d.device?.brand || ''} ${d.device?.model || ''}\n- Status Terkini: ${d.order.status}\n${d.diagnostics?.diagnosisResult ? `- Hasil Diagnosis: ${d.diagnostics.diagnosisResult}\n` : ''}${d.diagnostics?.repairAction ? `- Tindakan Perbaikan: ${d.diagnostics.repairAction}\n` : ''}\nTerima kasih telah mempercayakan perawatan unit Anda kepada kami.`,
      );
      setCalTitle(
        `Jadwal Service / Pengambilan: ${d.order.serviceNumber} (${d.customer?.name || ''})`,
      );
      setCalLocation(d.customer?.address || '');
      setCalDesc(
        `Unit: ${d.device?.brand || ''} ${d.device?.model || ''} · Keluhan: ${d.order.complaint}`,
      );
      const tomorrow = new Date(Date.now() + 86400000);
      tomorrow.setHours(10, 0, 0, 0);
      setCalStart(tomorrow.toISOString().slice(0, 16));

      const feedbackUrl = d.order.feedbackToken
        ? `${window.location.origin}/?respon=${d.order.feedbackToken}`
        : '';
      const defaultWa = [
        `Halo ${d.customer?.name || 'Customer'}, kami dari Technical Service Workshop.`,
        `Kami menginformasikan unit ${d.device?.deviceType || ''} ${d.device?.brand || ''} ${d.device?.model || ''} (No. Service: ${d.order.serviceNumber}) saat ini berstatus "${d.order.status}".`,
        `Bagaimana respon kepuasan Anda terhadap layanan kami (Puas / Biasa / Buruk)?`,
        feedbackUrl
          ? `Anda dapat mengisi penilaian langsung melalui tautan berikut: ${feedbackUrl}`
          : '',
        `Terima kasih atas kepercayaan Anda.`,
      ]
        .filter(Boolean)
        .join('\n');
      setWaMessage(d.order.followupMessage || defaultWa);
      setFeedbackValue(d.order.customerFeedback || '');
      setFeedbackNotes(d.order.customerFeedbackNotes || '');

      if (partsRes.ok) {
        const pData = (await partsRes.json()) as { spareparts?: Sparepart[] };
        setCatalogParts(pData.spareparts || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStatus(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/services/${serviceId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          newStatus,
          activityNotes: statusNotes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status.');
      setStatusNotes('');
      setNotice(`Status service berhasil diperbarui menjadi "${newStatus}".`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal update status.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSaveDiagnostics = async (sectionLabel: string) => {
    setSavingSection(sectionLabel);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/services/${serviceId}/diagnostics`, {
        method: 'PUT',
        body: JSON.stringify({
          complaint,
          initialInspection,
          diagnosisResult,
          rootCause,
          repairAction,
          inspectedComponents,
          replacedComponentsSummary,
          technicianNotes,
          testResult,
          sectionLabel,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan catatan.');
      setNotice(`Bagian "${sectionLabel}" berhasil disimpan ke database.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan diagnosis.');
    } finally {
      setSavingSection(null);
    }
  };

  const handleAiDiagnosisAssist = async () => {
    if (!detail?.device) return;
    setLoadingAiAdvice(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/diagnose', {
        method: 'POST',
        body: JSON.stringify({
          deviceType: detail.device.deviceType,
          brand: detail.device.brand,
          model: detail.device.model,
          complaint: complaint || detail.order.complaint,
          initialInspection,
        }),
      });
      const json = (await res.json()) as {
        assistance?: AiDiagnosisAdvice;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Gagal meminta saran diagnosis AI.');
      setAiAdvice(json.assistance || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi asisten AI.');
    } finally {
      setLoadingAiAdvice(false);
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Ukuran foto maksimal 4MB.');
      return;
    }
    setUploadingPhoto(true);
    setError(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const res = await authFetch(`/api/services/${serviceId}/photos`, {
          method: 'POST',
          body: JSON.stringify({
            stage: photoStage,
            caption: photoCaption || `Dokumentasi ${photoStage}`,
            mimeType: file.type || 'image/jpeg',
            dataUrl,
          }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(json.error || 'Gagal mengunggah foto.');
        setPhotoCaption('');
        setNotice(`Foto tahap "${photoStage}" berhasil disimpan.`);
        await loadDetail();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
      } finally {
        setUploadingPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeSavedPhoto = async (photo: ServiceDetailData['photos'][number]) => {
    setAnalyzingPhotoId(photo.id);
    setError(null);
    try {
      const res = await authFetch('/api/ai/analyze-photo', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl: photo.dataUrl,
          photoId: photo.id,
          stage: photo.stage,
          deviceType: detail?.device?.deviceType,
          brand: detail?.device?.brand,
          model: detail?.device?.model,
          complaint: detail?.order.complaint,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menganalisis foto.');
      setNotice('Analisis foto AI berhasil disimpan.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis foto.');
    } finally {
      setAnalyzingPhotoId(null);
    }
  };

  const handleAddSparepart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartId) return;
    setAddingPart(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/services/${serviceId}/spareparts`, {
        method: 'POST',
        body: JSON.stringify({
          sparepartId: Number(selectedPartId),
          quantity: partQty,
          condition: partCondition,
          notes: partNotes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal mencatat sparepart.');
      setPartNotes('');
      setPartQty(1);
      setNotice('Pemakaian sparepart berhasil dicatat.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah sparepart.');
    } finally {
      setAddingPart(false);
    }
  };

  const handleCreateQuickSparepart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/spareparts', {
        method: 'POST',
        body: JSON.stringify({
          name: newPartName,
          category: newPartCategory,
          brand: newPartBrand,
          stockEnabled: true,
          stockQty: newPartStock,
          price: newPartPrice,
        }),
      });
      const json = (await res.json()) as { sparepart?: Sparepart; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal membuat sparepart.');
      setShowNewPartForm(false);
      setNewPartName('');
      await loadDetail();
      if (json.sparepart) setSelectedPartId(String(json.sparepart.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah sparepart baru.');
    }
  };

  const handleEnsureWorkspaceToken = async (): Promise<string | null> => {
    if (workspaceToken) return workspaceToken;
    const tok = await connectWorkspaceSession();
    setWorkspaceToken(tok);
    onWorkspaceTokenChange(tok);
    return tok;
  };

  const handleLoadGmailThreads = async () => {
    try {
      const tok = await handleEnsureWorkspaceToken();
      if (!tok) return;
      const q = detail?.customer?.email || detail?.order.serviceNumber || '';
      const threads = await listGmailThreadsForQuery(tok, q);
      setGmailThreads(threads);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca Gmail.');
    }
  };

  const handleLogFollowup = async () => {
    try {
      const res = await authFetch(`/api/services/${serviceId}/followup`, {
        method: 'POST',
        body: JSON.stringify({ message: waMessage }),
      });
      if (res.ok) {
        setNotice('Follow up WhatsApp dicatat dalam log aktivitas service.');
        await loadDetail();
      }
    } catch {
      // ignore non-blocking log error
    }
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackValue) {
      setError('Pilih salah satu respon kepuasan customer: Puas, Biasa, atau Buruk.');
      return;
    }
    setSavingFeedback(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/services/${serviceId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({
          feedback: feedbackValue,
          notes: feedbackNotes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan respon customer.');
      setNotice(`Respon kepuasan customer disimpan sebagai "${feedbackValue}".`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan respon customer.');
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleCopyFeedbackLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setNotice(`Salin tautan respon customer: ${link}`);
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan tindakan.');
      setConfirmState(null);
    } finally {
      setConfirmLoading(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
        Memuat detail nomor service...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-900">
          {error || 'Data service tidak ditemukan.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
        >
          Kembali
        </button>
      </div>
    );
  }

  const { order, customer, device, statusHistory, sparepartsUsed, photos } = detail;

  const diagnosticFields: Array<{
    key: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
  }> = [
    {
      key: '1. Keluhan Customer',
      label: '1. Keluhan Customer',
      value: complaint,
      onChange: setComplaint,
      placeholder: 'Keluhan yang disampaikan customer saat penerimaan...',
    },
    {
      key: '2. Pemeriksaan Awal',
      label: '2. Pemeriksaan Awal',
      value: initialInspection,
      onChange: setInitialInspection,
      placeholder: 'Kondisi kelistrikan, nozzle check, suara mekanik, fisik awal...',
    },
    {
      key: '3. Hasil Diagnosis',
      label: '3. Hasil Diagnosis',
      value: diagnosisResult,
      onChange: setDiagnosisResult,
      placeholder: 'Kesimpulan pemeriksaan teknis terhadap kerusakan unit...',
    },
    {
      key: '4. Penyebab Kerusakan',
      label: '4. Penyebab Kerusakan',
      value: rootCause,
      onChange: setRootCause,
      placeholder: 'Akar masalah kerusakan (mis. tinta mengering, kapasitor flash bocor)...',
    },
    {
      key: '5. Tindakan Perbaikan',
      label: '5. Tindakan Perbaikan',
      value: repairAction,
      onChange: setRepairAction,
      placeholder: 'Langkah perbaikan yang dilakukan teknisi...',
    },
    {
      key: '6. Komponen yang Diperiksa',
      label: '6. Komponen yang Diperiksa',
      value: inspectedComponents,
      onChange: setInspectedComponents,
      placeholder: 'Printhead, mainboard, power supply, lampu xenon, sensor kertas...',
    },
    {
      key: '7. Komponen yang Diganti',
      label: '7. Ringkasan Komponen yang Diganti',
      value: replacedComponentsSummary,
      onChange: setReplacedComponentsSummary,
      placeholder: 'Daftar komponen yang diganti (detail stok dicatat pada tab Sparepart)...',
    },
    {
      key: '8. Catatan Teknisi',
      label: '8. Catatan Teknisi',
      value: technicianNotes,
      onChange: setTechnicianNotes,
      placeholder: 'Saran perawatan atau catatan internal teknisi...',
    },
    {
      key: '10. Hasil Pengujian',
      label: '10. Hasil Pengujian (QC)',
      value: testResult,
      onChange: setTestResult,
      placeholder: 'Hasil test print / flash test / uji ketahanan setelah perbaikan...',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {order.serviceNumber}
                </h2>
                <StatusBadge status={order.status} />
                <FeedbackBadge feedback={order.customerFeedback} />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Masuk {order.receivedDate}
                {order.completedDate ? ` · Selesai ${order.completedDate}` : ''} · Prioritas{' '}
                {order.priority}
              </p>
            </div>
          </div>

          {/* Quick Status Change Form */}
          <form
            onSubmit={handleStatusUpdate}
            className="flex flex-wrap items-center gap-2 w-full lg:w-auto"
          >
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              className="h-10 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
              aria-label="Status Baru"
            >
              {SERVICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={statusNotes}
              onChange={(e) => setStatusNotes(e.target.value)}
              placeholder="Catatan perubahan status..."
              className="h-10 px-3 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg flex-1 lg:w-56"
            />
            <button
              type="submit"
              disabled={savingStatus}
              className="h-10 px-4 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              {savingStatus ? 'Menyimpan...' : 'Update Status'}
            </button>
          </form>
        </div>

        {/* Unit & Customer Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5">Customer</p>
            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              {customer?.name || '-'}
            </p>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              {customer?.phone} {customer?.email ? `· ${customer.email}` : ''}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5">Unit &amp; Serial Number</p>
            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              {device?.deviceType} — {device?.brand} {device?.model}
            </p>
            <p className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
              SN: {device?.serialNumber || 'Tidak terbaca / Kosong'} ({device?.deviceCode})
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5">Kelengkapan &amp; Fisik</p>
            <p className="text-slate-800 dark:text-slate-200">
              {order.accessories || 'Tidak ada catatan kelengkapan'}
            </p>
            <p className="text-slate-600 dark:text-slate-400 mt-0.5">
              {order.physicalCondition || 'Kondisi fisik standar'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto">
        {[
          { id: 'timeline', label: `Tracking & Timeline (${statusHistory.length})` },
          { id: 'diagnosis', label: 'Diagnosis & Perbaikan (10 Bagian)' },
          { id: 'spareparts', label: `Sparepart (${sparepartsUsed.length})` },
          { id: 'followup', label: 'Follow Up WA & Respon' },
          { id: 'workspace', label: 'Gmail & Kalender' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() =>
              setActiveTab(
                tab.id as
                  | 'timeline'
                  | 'diagnosis'
                  | 'spareparts'
                  | 'followup'
                  | 'workspace',
              )
            }
            className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TRACKING TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-5">
              Timeline Perjalanan Service
            </h3>
            <div className="relative pl-6 space-y-6 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
              {statusHistory.map((item) => (
                <div key={item.id} className="relative">
                  <div className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-slate-900 dark:bg-blue-500 border-4 border-white dark:border-slate-900 flex items-center justify-center" />
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.previousStatus && (
                          <>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {item.previousStatus}
                            </span>
                            <span className="text-xs text-slate-400 dark:text-slate-500">→</span>
                          </>
                        )}
                        <StatusBadge status={item.newStatus} />
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDateTimeId(item.changedAt)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-200">
                      {item.activityNotes || 'Status diperbarui'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      Oleh teknisi: <span className="font-medium text-slate-700 dark:text-slate-300">{item.technicianName}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Log Aktivitas Teknis
            </h3>
            {detail.actions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada log pembaruan diagnosis atau tindakan teknis.
              </p>
            ) : (
              <div className="space-y-3">
                {detail.actions.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 text-xs"
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{act.actionType}</p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{act.description}</p>
                    <p className="text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                      {act.technicianName} · {formatDateTimeId(act.performedAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DIAGNOSIS & PERBAIKAN (10 BAGIAN) */}
      {activeTab === 'diagnosis' && (
        <div className="space-y-6">
          {/* AI Diagnosis Assistant Banner */}
          <div className="bg-slate-900 dark:bg-slate-900 border border-slate-800 text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-400" />
                <span>Asisten Diagnosis Teknis AI</span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Dapatkan rekomendasi penyebab kerusakan, langkah cek komponen, dan part yang perlu diperiksa untuk {device?.brand} {device?.model}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleAiDiagnosisAssist()}
              disabled={loadingAiAdvice}
              className="h-10 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              {loadingAiAdvice ? 'Menganalisis...' : 'Minta Analisis Teknis AI'}
            </button>
          </div>

          {aiAdvice && (
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Rekomendasi Teknis AI
                </span>
                <span className="font-semibold text-blue-800 dark:text-blue-300">
                  Kompleksitas: {aiAdvice.estimatedComplexity}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{aiAdvice.technicianAdvice}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-blue-100 dark:border-blue-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Kemungkinan Penyebab</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {aiAdvice.probableCauses.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-blue-100 dark:border-blue-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Langkah Pemeriksaan</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {aiAdvice.diagnosticSteps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-blue-100 dark:border-blue-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Komponen / Part Terkait</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {aiAdvice.recommendedParts.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Sections 1-8 & 10 with Individual Save Buttons */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {diagnosticFields.map((field) => (
              <div
                key={field.key}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {field.label}
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleSaveDiagnostics(field.key)}
                      disabled={savingSection !== null}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-md hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingSection === field.key ? 'Menyimpan...' : 'Simpan'}
                      </span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-800"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveDiagnostics('Semua Bagian Diagnosis')}
              disabled={savingSection !== null}
              className="h-11 px-6 inline-flex items-center gap-2 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Seluruh Catatan Diagnosis &amp; Perbaikan</span>
            </button>
          </div>

          {/* Section 9: Foto Sebelum & Sesudah Perbaikan */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                9. Foto Sebelum &amp; Sesudah Perbaikan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dokumentasi foto privat workshop · Mendukung analisis AI &amp; backup ke Google Drive
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={photoStage}
                onChange={(e) => setPhotoStage(e.target.value)}
                className="h-10 px-3 text-xs font-medium bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {PHOTO_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="Keterangan foto (opsional)"
                className="h-10 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg flex-1 min-w-[180px]"
              />
              <label className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer">
                <Camera className="w-4 h-4" />
                <span>{uploadingPhoto ? 'Mengunggah...' : 'Unggah Foto'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadPhoto}
                  disabled={uploadingPhoto}
                  className="hidden"
                />
              </label>
            </div>

            {photos.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                Belum ada foto dokumentasi untuk nomor service ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {photos.map((photo) => {
                  let parsedAi: {
                    summary?: string;
                    severity?: string;
                  } | null = null;
                  if (photo.aiAnalysis) {
                    try {
                      parsedAi = JSON.parse(photo.aiAnalysis) as {
                        summary?: string;
                        severity?: string;
                      };
                    } catch {
                      parsedAi = null;
                    }
                  }

                  return (
                    <div
                      key={photo.id}
                      className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800/70 flex flex-col justify-between"
                    >
                      <div>
                        <img
                          src={photo.dataUrl}
                          alt={photo.caption || photo.stage}
                          className="w-full h-48 object-cover bg-slate-200 dark:bg-slate-800"
                        />
                        <div className="p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {photo.stage}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {photo.uploadedBy}
                            </span>
                          </div>
                          {photo.caption && (
                            <p className="text-slate-600 dark:text-slate-300">{photo.caption}</p>
                          )}
                          {parsedAi?.summary && (
                            <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-blue-100 dark:border-blue-900 text-slate-700 dark:text-slate-300 mt-2">
                              <p className="font-semibold text-blue-800 dark:text-blue-400 mb-0.5">
                                Analisis AI ({parsedAi.severity || '-'})
                              </p>
                              <p className="leading-snug">{parsedAi.summary}</p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleAnalyzeSavedPhoto(photo)}
                          disabled={analyzingPhotoId === photo.id}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {analyzingPhotoId === photo.id
                              ? 'Menganalisis...'
                              : 'Analisis AI'}
                          </span>
                        </button>

                        {photo.driveWebLink ? (
                          <a
                            href={photo.driveWebLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Drive</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: 'Simpan Foto ke Google Drive?',
                                description: `Foto tahap "${photo.stage}" (${order.serviceNumber}) akan diunggah ke akun Google Drive Anda.`,
                                confirmLabel: 'Unggah ke Drive',
                                variant: 'primary',
                                onConfirm: async () => {
                                  const tok = await handleEnsureWorkspaceToken();
                                  if (!tok) {
                                    throw new Error(
                                      'Silakan hubungkan sesi Google Workspace terlebih dahulu.',
                                    );
                                  }
                                  const uploaded = await uploadPhotoToDrive(
                                    tok,
                                    `${order.serviceNumber}_${photo.stage.replace(/\s+/g, '_')}_${photo.id}.jpg`,
                                    photo.mimeType,
                                    photo.dataUrl,
                                  );
                                  await authFetch(
                                    `/api/services/${serviceId}/photos/${photo.id}/drive`,
                                    {
                                      method: 'PATCH',
                                      body: JSON.stringify({
                                        driveFileId: uploaded.id,
                                        driveWebLink: uploaded.webViewLink,
                                      }),
                                    },
                                  );
                                  setNotice('Foto berhasil dicadangkan ke Google Drive.');
                                  await loadDetail();
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            <HardDriveUpload className="w-3.5 h-3.5" />
                            <span>Backup Drive</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: 'Hapus Foto Dokumentasi?',
                              description:
                                'Foto dokumentasi ini akan dihapus permanen dari database workshop.',
                              confirmLabel: 'Hapus Foto',
                              variant: 'danger',
                              onConfirm: async () => {
                                const res = await authFetch(
                                  `/api/services/${serviceId}/photos/${photo.id}`,
                                  { method: 'DELETE' },
                                );
                                if (!res.ok) throw new Error('Gagal menghapus foto.');
                                setNotice('Foto dokumentasi dihapus.');
                                await loadDetail();
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SPAREPARTS */}
      {activeTab === 'spareparts' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Catat Pemakaian Sparepart
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Jika kondisi &ldquo;Diganti&rdquo; dipilih dan stok diaktifkan, stok otomatis berkurang dengan audit trail.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewPartForm((prev) => !prev)}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Master Sparepart</span>
              </button>
            </div>

            {showNewPartForm && (
              <form
                onSubmit={handleCreateQuickSparepart}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-5 gap-3"
              >
                <input
                  type="text"
                  required
                  value={newPartName}
                  onChange={(e) => setNewPartName(e.target.value)}
                  placeholder="Nama sparepart *"
                  className="h-9 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  value={newPartCategory}
                  onChange={(e) => setNewPartCategory(e.target.value)}
                  placeholder="Kategori *"
                  className="h-9 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  value={newPartStock}
                  onChange={(e) => setNewPartStock(Number(e.target.value))}
                  placeholder="Stok awal"
                  className="h-9 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={newPartPrice}
                    onChange={(e) => setNewPartPrice(Number(e.target.value))}
                    placeholder="Harga"
                    className="h-9 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg w-full"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg whitespace-nowrap"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            )}

            <form
              onSubmit={handleAddSparepart}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pilih Sparepart
                </label>
                <select
                  required
                  value={selectedPartId}
                  onChange={(e) => setSelectedPartId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="">-- Pilih dari database sparepart --</option>
                  {catalogParts.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.partCode} · {sp.name} (
                      {sp.stockEnabled ? `Stok: ${sp.stockQty}` : 'Non-stok'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Jumlah
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={partQty}
                  onChange={(e) => setPartQty(Number(e.target.value))}
                  className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg tabular-nums"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kondisi Tindakan
                </label>
                <select
                  value={partCondition}
                  onChange={(e) => setPartCondition(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {SPAREPART_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan
                </label>
                <input
                  type="text"
                  value={partNotes}
                  onChange={(e) => setPartNotes(e.target.value)}
                  placeholder="Catatan..."
                  className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={addingPart || !selectedPartId}
                  className="w-full h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{addingPart ? 'Menyimpan...' : 'Catat Part'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Used Spareparts List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Daftar Sparepart pada {order.serviceNumber}
              </h3>
            </div>

            {sparepartsUsed.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada sparepart yang dicatat untuk pekerjaan service ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {sparepartsUsed.map((sp) => (
                  <div
                    key={sp.id}
                    className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      sp.isReversed ? 'bg-slate-50 dark:bg-slate-800/40 opacity-65' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {sp.partCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{sp.condition}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{sp.quantity} pcs</span>
                        {sp.price > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatRupiah(sp.price * sp.quantity)}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {sp.sparepartName}{' '}
                        {sp.isReversed && (
                          <span className="text-xs font-normal text-rose-700 dark:text-rose-400">
                            (Dibatalkan &amp; Stok Dikembalikan)
                          </span>
                        )}
                      </p>
                      {sp.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sp.notes}</p>
                      )}
                    </div>

                    {!sp.isReversed && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Batalkan Pemakaian Sparepart?',
                            description: `Transaksi pemakaian "${sp.sparepartName}" (${sp.quantity} pcs) akan dibatalkan. Jika stok sempat terpotong, stok akan dikembalikan otomatis dengan catatan audit.`,
                            confirmLabel: 'Ya, Batalkan & Koreksi',
                            variant: 'danger',
                            onConfirm: async () => {
                              const res = await authFetch(
                                `/api/services/${serviceId}/spareparts/${sp.id}/reverse`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    reason: `Pembatalan dari detail ${order.serviceNumber}`,
                                  }),
                                },
                              );
                              if (!res.ok) {
                                const err = (await res.json()) as { error?: string };
                                throw new Error(
                                  err.error || 'Gagal membatalkan pemakaian sparepart.',
                                );
                              }
                              setNotice(
                                'Pemakaian sparepart dibatalkan dan stok dikembalikan.',
                              );
                              await loadDetail();
                            },
                          })
                        }
                        className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Batalkan Transaksi</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GMAIL & GOOGLE CALENDAR */}
      {activeTab === 'workspace' && (
        <div className="space-y-6">
          {!workspaceToken && (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Sesi token Google Workspace belum aktif pada tab browser ini. Hubungkan ulang untuk mengirim email Gmail atau membuat jadwal Google Calendar.
              </p>
              <button
                type="button"
                onClick={() => void handleEnsureWorkspaceToken()}
                className="h-9 px-4 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500"
              >
                Hubungkan Sesi Workspace
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Send Email via Gmail */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Kirim Update Customer via Gmail</span>
                </h3>
                <button
                  type="button"
                  onClick={() => void handleLoadGmailThreads()}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Cek Riwayat Email
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Tujuan
                  </label>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="customer@email.com"
                    className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Subjek Email
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Isi Pesan
                  </label>
                  <textarea
                    rows={6}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  disabled={!emailTo.trim()}
                  onClick={() =>
                    setConfirmState({
                      open: true,
                      title: 'Kirim Email via Gmail?',
                      description: `Email notifikasi status service akan dikirim ke "${emailTo}" dengan subjek "${emailSubject}".`,
                      confirmLabel: 'Kirim Email Sekarang',
                      variant: 'primary',
                      onConfirm: async () => {
                        const tok = await handleEnsureWorkspaceToken();
                        if (!tok) {
                          throw new Error('Silakan hubungkan sesi Workspace terlebih dahulu.');
                        }
                        await sendEmailViaGmail(tok, emailTo, emailSubject, emailBody);
                        setNotice(`Email pembaruan service berhasil dikirim ke ${emailTo}.`);
                      },
                    })
                  }
                  className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
                >
                  <Mail className="w-4 h-4" />
                  <span>Kirim Email Customer</span>
                </button>
              </div>

              {gmailThreads.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Pesan Gmail Terkait ({gmailThreads.length})
                  </p>
                  {gmailThreads.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 text-xs"
                    >
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{t.subject}</p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">{t.from}</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{t.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Schedule Google Calendar Event */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Jadwalkan di Google Calendar</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Buat jadwal kunjungan teknisi atau janji pengambilan unit di Google Calendar Anda.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Judul Jadwal
                  </label>
                  <input
                    type="text"
                    value={calTitle}
                    onChange={(e) => setCalTitle(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Waktu Mulai (Durasi 1 Jam)
                  </label>
                  <input
                    type="datetime-local"
                    value={calStart}
                    onChange={(e) => setCalStart(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={calLocation}
                    onChange={(e) => setCalLocation(e.target.value)}
                    placeholder="Workshop atau alamat customer"
                    className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Jadwal
                  </label>
                  <textarea
                    rows={3}
                    value={calDesc}
                    onChange={(e) => setCalDesc(e.target.value)}
                    className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  disabled={!calTitle.trim() || !calStart}
                  onClick={() =>
                    setConfirmState({
                      open: true,
                      title: 'Buat Jadwal di Google Calendar?',
                      description: `Acara "${calTitle}" pada ${calStart.replace('T', ' ')} akan ditambahkan ke Google Calendar utama Anda.`,
                      confirmLabel: 'Buat Jadwal Calendar',
                      variant: 'primary',
                      onConfirm: async () => {
                        const tok = await handleEnsureWorkspaceToken();
                        if (!tok) {
                          throw new Error('Silakan hubungkan sesi Workspace terlebih dahulu.');
                        }
                        const startDate = new Date(calStart);
                        const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
                        await createCalendarEvent(tok, {
                          summary: calTitle,
                          description: calDesc,
                          location: calLocation,
                          startDateTime: startDate.toISOString(),
                          endDateTime: endDate.toISOString(),
                        });
                        setNotice('Jadwal berhasil ditambahkan ke Google Calendar.');
                      },
                    })
                  }
                  className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Tambahkan ke Calendar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FOLLOW UP WHATSAPP & RESPON CUSTOMER */}
      {activeTab === 'followup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* WhatsApp Follow-Up Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Follow Up Customer via WhatsApp</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kirim pesan konfirmasi selesai / survei kepuasan ke nomor WhatsApp customer.
                </p>
              </div>
              {order.followupSentAt && (
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Terakhir dikirim: {formatDateTimeId(order.followupSentAt)}
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Nomor WhatsApp Tujuan:</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {customer?.phone || '-'}
                </span>
              </div>
              {order.feedbackToken && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                    Link Respon: {`${window.location.origin}/?respon=${order.feedbackToken}`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyFeedbackLink(
                        `${window.location.origin}/?respon=${order.feedbackToken}`,
                      )
                    }
                    className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold hover:underline"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedLink ? 'Tersalin!' : 'Salin Link'}</span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Pesan Follow Up WhatsApp
              </label>
              <textarea
                rows={6}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={buildWhatsAppUrl(customer?.phone || '', waMessage)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void handleLogFollowup()}
                className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim Follow Up via WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => void handleLogFollowup()}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Catat Log Follow Up</span>
              </button>
            </div>
          </div>

          {/* Customer Response (Puas / Biasa / Buruk) Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Respon Kepuasan Customer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Otomatis terhubung dengan tautan feedback WhatsApp atau dapat dicatat manual oleh admin.
                </p>
              </div>
              <FeedbackBadge feedback={order.customerFeedback} />
            </div>

            {order.customerFeedbackAt && (
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Direspon pada: {formatDateTimeId(order.customerFeedbackAt)}
              </p>
            )}

            <form onSubmit={handleSaveFeedback} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Kategori Respon Customer
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {CUSTOMER_FEEDBACK_OPTIONS.map((opt) => {
                    const Icon = opt === 'Puas' ? Smile : opt === 'Biasa' ? Meh : Frown;
                    const isSelected = feedbackValue === opt;
                    const activeStyles =
                      opt === 'Puas'
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                        : opt === 'Biasa'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                          : 'border-rose-600 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200';
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFeedbackValue(opt)}
                        className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-colors ${
                          isSelected
                            ? activeStyles
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="text-xs font-bold">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Catatan / Masukan Customer
                </label>
                <textarea
                  rows={4}
                  value={feedbackNotes}
                  onChange={(e) => setFeedbackNotes(e.target.value)}
                  placeholder="Ringkasan balasan WhatsApp atau keluhan lanjutan dari customer..."
                  className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={savingFeedback || !feedbackValue}
                className="h-10 px-5 inline-flex items-center gap-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingFeedback ? 'Menyimpan...' : 'Simpan Respon Customer'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Explicit User Confirmation Modal */}
      {confirmState && (
        <ConfirmModal
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          isLoading={confirmLoading}
          onConfirm={() => void runConfirmedAction()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
