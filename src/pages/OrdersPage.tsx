import { FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { TDS_TEMPLATE_KEY } from '../../shared/terminationOfDesignation.js';
import {
  Award,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FilePenLine,
  FileText,
  Filter,
  Loader2,
  Plus,
  RotateCcw,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DocumentTemplatePanel } from '../components/orders/DocumentTemplatePanel';
import { DocumentEditorModule } from '../components/document/DocumentEditorModule';
import { DocumentErrorBoundary } from '../components/document/DocumentErrorBoundary';
import { DocumentPageSheet } from '../components/document/canvas/DocumentPageSheet';
import { GeneratedOrderPreview } from '../components/orders/GeneratedOrderPreview';
import {
  buildCanonicalOrderDocumentHtml,
  CANONICAL_DOCUMENT_CONFIG
} from '../components/document/utils/sharedOrderDocument';
import {
  createDocumentApi,
  fetchOrderDocumentForEditApi,
  saveOrderDocumentFromEditorApi,
  updateDocumentApi
} from '../services/documentsApi';
import type { DocumentRecord } from '../services/documentsApi';
import { LeaveCalendar, MONTH_NAMES } from '../components/orders/LeaveCalendar';
import { LeaveCalendarForm } from '../components/orders/LeaveCalendarForm';
import { OrderTypeSelectorModal } from '../components/orders/OrderTypeSelectorModal';
import { NotificationToast } from '../components/common/NotificationToast';
import { ExportPrintModal } from '../components/common/ExportPrintModal';
import { Modal } from '../components/common/Modal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import './ModulePages.css';
import './RecordsModules.css';
import { PageHeader } from '../components/common/SystemUI';
import { useAuthRole } from '../context/AuthRoleContext';
import { hasManagementAccess } from '../utils/accessControl';
import { useBodyScrollLock } from '../utils/useBodyScrollLock';
import { getOfficialOrderNumber, getOrderNumberDisplay } from '../utils/orderNumber';
import type { LeaveRecord, OrderRecord } from '../types/pais';
import { LEAVE_TYPES, getLeaveTypePresentation } from '../data/leaveTypes';
import {
  getGeneratedOrderDocumentContentApi,
  getGeneratedOrderPreviewPdfApi,
  getGeneratedOrderPreviewPdfContentApi
} from '../services/api';
import type { OrderStatusHistoryRecord } from '../services/api';
import {
  getOrderPurposeLabel,
  formatOrderPurposeLabel,
  LEGACY_ORDER_STATUS_OPTIONS,
  ORDER_DOCUMENT_STATUS_OPTIONS,
  ORDER_PURPOSE_OPTIONS,
  ORDER_SERIES_OPTIONS,
  getOrderPurposeDefinition,
  type OrderDocumentStatus,
  type OrderPersonnelRoleCode,
  type OrderPurposeCode,
  type OrderSeries,
} from '../constants/orders';

type DashboardRecord =
  | { kind: 'order'; id: string; reference: string; recordType: string; subtype: string; title: string; personnel: string; date: string; status: string; source: OrderRecord }
  | { kind: 'leave'; id: string; reference: string; recordType: string; subtype: string; title: string; personnel: string; date: string; status: string; source: LeaveRecord };

const ORDER_STATUSES = [...ORDER_DOCUMENT_STATUS_OPTIONS.map(option => option.value), ...LEGACY_ORDER_STATUS_OPTIONS];
const LOCKED_ORDER_STATUSES = new Set<OrderDocumentStatus | string>(['Signed', 'Released', 'Archived', 'Revoked']);
const DEFAULT_CERTIFYING_OFFICIAL = 'VICTORIO M DELA PEÑA, JR';
const DEFAULT_CERTIFYING_OFFICIAL_RANK = 'Police Colonel';
const DEFAULT_CERTIFYING_OFFICIAL_POSITION = 'Chief, Administrative and Resource Management Division';
const ORDER_PURPOSE_HELP: Record<OrderPurposeCode, string> = {
  DES: 'Assign personnel to a designation and unit.',
  TDS: 'End a designation currently held by selected personnel.',
  DO: 'Temporarily detail personnel to another location or unit.',
  DOX: 'Extend an existing detail order.',
  TR: 'Authorize official travel for selected personnel.',
  RA: 'Move personnel between sub-units.',
  UA: 'Move personnel from one unit to another.',
  CSC: 'Record a combination of service.',
  LV: 'Authorize leave for a selected person and date range.',
  AW: 'Recognize selected personnel with an award.',
  CCS: 'Record a change in civil status.',
  AO: 'Assign personnel to a unit and position.',
  PR: 'Record a promotion from one rank to another.',
  PA: 'Appoint selected personnel to a position.',
  RG: 'Record a resignation and its effective date.',
  LP: 'Record eligibility for longevity pay.',
  RCA: 'Record eligibility for replacement clothing allowance.',
  SP: 'Record specialty and eligibility for specialist pay.',
  AWOL: 'Record an absence without leave.',
  CN: 'Record a change of name.',
  CHAPS: 'Record a change in appointed status.'
};

const ORDER_FIELD_HELP: Record<string, string> = {
  designation: 'Enter the official designation or duty title.',
  assignedUnit: 'Enter the unit where the person will serve.',
  reason: 'Explain the reason that should appear in the order.',
  detailLocation: 'Enter the unit or location where the detail will take place.',
  detailStartDate: 'The first day the detail applies.',
  detailEndDate: 'The last day of the detail, if one has been set.',
  originalDetailOrder: 'Enter the order number or reference for the existing detail.',
  originalDesignationOrder: 'Enter the full order number that originally designated the personnel, such as ITMS-GO-DES-2026-108.',
  originalDesignationOrderDate: 'Enter the date of the original designation order.',
  extensionEndDate: 'The last day covered by the extension.',
  destinations: 'List each destination, in travel sequence if there is more than one.',
  travelStartDate: 'The first day of official travel.',
  travelEndDate: 'The last day of official travel.',
  activity: 'Describe the official activity or reason for travel.',
  fromSubUnit: 'Select or enter the person’s current sub-unit.',
  toSubUnit: 'Select or enter the sub-unit they will move to.',
  fromUnit: 'Select or enter the person’s current unit.',
  toUnit: 'Select or enter the unit they will move to.',
  combinationDetails: 'Describe the services being combined.',
  leaveType: 'Choose the applicable leave category.',
  leaveStartDate: 'The first day of leave.',
  leaveEndDate: 'The last day of leave.',
  awardTitle: 'Enter the formal name of the award.',
  citation: 'Describe the achievement or service being recognized.',
  previousCivilStatus: 'Enter the civil status currently on record.',
  newCivilStatus: 'Enter the updated civil status.',
  position: 'Enter the person’s position or assignment.',
  rankFrom: 'Enter the rank before promotion.',
  rankTo: 'Enter the new rank.',
  appointmentPosition: 'Enter the position the person is appointed to.',
  resignationDate: 'The date the resignation takes effect.',
  eligibilityBasis: 'Summarize the basis for eligibility.',
  specialty: 'Enter the specialty related to this pay action.',
  absenceStartDate: 'The first day the person was absent without leave.',
  lastKnownDuty: 'Enter the last known duty assignment or location.',
  previousName: 'Enter the name currently on record.',
  newName: 'Enter the updated name as it should appear on record.',
  previousAppointedStatus: 'Enter the appointed status currently on record.',
  newAppointedStatus: 'Enter the updated appointed status.'
};

const normalizedOrderStatus = (order: OrderRecord): OrderDocumentStatus => {
  const value = order.documentStatus || order.status;
  if (ORDER_DOCUMENT_STATUS_OPTIONS.some(option => option.value === value)) return value as OrderDocumentStatus;
  if (value === 'Pending') return 'For Approval';
  return 'Draft';
};

const hasGeneratedOrderDocument = (order: OrderRecord) => {
  return Boolean(order.generatedDocument?.storagePath);
};

const hasCurrentOrderTemplate = (order: OrderRecord) => {
  if (order.purposeCode === 'TDS') return order.generatedDocument?.templateKey === TDS_TEMPLATE_KEY;
  const [major, minor] = (order.generatedDocument?.templateVersion || '').split('.').map(Number);
  return major > 1 || (major === 1 && minor >= 12);
};

const hasLocalOrderDraft = (order: OrderRecord) => {
  try {
    const raw = localStorage.getItem('pais.local_order_documents.v1');
    if (raw) {
      const map = JSON.parse(raw);
      if (map[order.id]?.content_html) return true;
    }
  } catch {}
  return false;
};

const legacySeriesFromOrder = (order: OrderRecord): OrderSeries => order.series || 'SO';
const legacyPurposeFromOrder = (order: OrderRecord): OrderPurposeCode => {
  if (order.purposeCode && ORDER_PURPOSE_OPTIONS.some(option => option.value === order.purposeCode)) {
    return order.purposeCode as OrderPurposeCode;
  }
  const legacyType = (order.orderType || order.type || '').toLowerCase();
  if (legacyType.includes('promotion')) return 'PR';
  if (legacyType.includes('award') || legacyType.includes('commend')) return 'AW';
  if (legacyType.includes('assignment')) return 'AO';
  if (legacyType.includes('relief')) return 'TDS';
  if (legacyType.includes('movement')) return 'DO';
  return 'DES';
};

const formatDate = (value?: string) => {
  if (!value) return '—';
  const clean = String(value).trim();
  if (!clean) return '—';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const d = new Date(year, month, day);
    return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const parsed = new Date(clean);
  return Number.isNaN(parsed.getTime())
    ? clean
    : parsed.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatDateRange = (start: string, end?: string) =>
  !end || end === start ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;

const formatOrderReference = (reference: string) => {
  return reference;
};

const ModalShell = ({
  title,
  eyebrow,
  onClose,
  children,
  maxWidth = 'max-w-3xl',
}: {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useBodyScrollLock(true);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!dialogRef.current?.contains(document.activeElement)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')).filter(element => !element.hasAttribute('hidden'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.requestAnimationFrame(() => {
      const initialFocus = dialogRef.current?.querySelector<HTMLElement>('[data-autofocus], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
      (initialFocus || dialogRef.current)?.focus();
    });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
  <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 backdrop-blur-sm p-2 sm:p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCloseRef.current(); }}>
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`my-2 flex max-h-[calc(100vh-1rem)] w-full ${maxWidth} flex-col overflow-hidden rounded-md border border-slate-300 bg-white shadow-2xl sm:my-4 sm:max-h-[92vh]`}>
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div>
          {eyebrow && <p className="record-kicker">{eyebrow}</p>}
          <h2 id={titleId} className="mt-1 text-xl font-bold text-slate-900">{title}</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" aria-label="Close">
          <X size={20} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  </div>
  );
};

export const OrdersPage = () => {
  const {
    role,
    backendConnected,
    personnelList,
    assignmentsList,
    ordersList,
    leaveList,
    addOrder,
    updateOrder,
    deleteOrder,
    transitionOrderStatus,
    restoreOrderStatus,
    fetchOrderStatusHistory,
    uploadOrderDocument,
    getOrderDocument,
    deleteOrderDocument,
    generateOrderDocument,
    uploadSignedOrderDocument,
    getSignedOrderDocument,
    deleteSignedOrderDocument,
    createCalendarLeave,
    updateCalendarLeave,
    deleteCalendarLeave,
  } = useAuthRole();

  const canEdit = hasManagementAccess(role);
  const [activeView, setActiveView] = useState<'list' | 'calendar' | 'templates'>('list');
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [leaveFormOpen, setLeaveFormOpen] = useState(false);
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveRecord | null>(null);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderHistory, setOrderHistory] = useState<OrderStatusHistoryRecord[]>([]);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRecord | null>(null);
  const [documentPreview, setDocumentPreview] = useState<{ order: OrderRecord; html: string } | null>(null);
  const [generatedPreview, setGeneratedPreview] = useState<{ order: OrderRecord; pdfUrl?: string; docxBlob?: Blob; version?: number } | null>(null);
  const [loadingDocumentPreview, setLoadingDocumentPreview] = useState(false);
  const [regeneratingDocument, setRegeneratingDocument] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [submittingRevoke, setSubmittingRevoke] = useState(false);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [restoreReason, setRestoreReason] = useState('');
  const [submittingRestore, setSubmittingRestore] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'order' | 'leave'; id: string; label: string } | null>(null);
  const [submittingDelete, setSubmittingDelete] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [orderEditingInDocumentEditor, setOrderEditingInDocumentEditor] = useState<{ order: OrderRecord; document: any } | null>(null);
  const [loadingOrderEditor, setLoadingOrderEditor] = useState(false);

  const handleEditOrderInDocumentEditor = async (order: OrderRecord) => {
    if (!getOfficialOrderNumber(order)) {
      setToast({ type: 'error', message: 'Issue this draft first to assign its official order number before editing or generating the document.' });
      return;
    }
    setLoadingOrderEditor(true);
    try {
      const data = await fetchOrderDocumentForEditApi(order.id);
      // Use the fetched document if it exists, regardless of HTML format.
      // This ensures user edits saved via the editor are preserved when reopening.
      // Only fall back to generating fresh content if no document is stored at all.
      if (data?.document) {
        setOrderEditingInDocumentEditor({ order, document: data.document });
        setLoadingOrderEditor(false);
        return;
      }
    } catch (e) {
      console.warn('Could not read existing local order document:', e);
    }

    const initialHtml = buildCanonicalOrderDocumentHtml(order, { personnelMap: personnelNames });

    const localDoc: DocumentRecord = {
      id: `doc-order-${order.id}`,
      title: `${getOrderNumberDisplay(order, 'Order')} - ${order.subject || 'Document'}`,
      description: order.subject || order.description || 'Administrative Order Document',
      document_type: order.orderType || 'Administrative Order',
      content_html: initialHtml,
      status: 'Draft',
      version: 1,
      page_size: CANONICAL_DOCUMENT_CONFIG.pageSize,
      orientation: CANONICAL_DOCUMENT_CONFIG.orientation,
      margin_top: CANONICAL_DOCUMENT_CONFIG.marginTop,
      margin_bottom: CANONICAL_DOCUMENT_CONFIG.marginBottom,
      margin_left: CANONICAL_DOCUMENT_CONFIG.marginLeft,
      margin_right: CANONICAL_DOCUMENT_CONFIG.marginRight,
      order_id: order.id,
      personnel_ids: order.personnelIds || [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    setOrderEditingInDocumentEditor({ order, document: localDoc });
    setLoadingOrderEditor(false);
  };

  const handleSaveOrderFromDocumentEditor = async (payload: {
    id?: string;
    order_id?: string | null;
    title: string;
    content_json: any;
    content_html: string;
    page_size?: string;
    orientation?: 'portrait' | 'landscape';
    margin_top?: number;
    margin_bottom?: number;
    margin_left?: number;
    margin_right?: number;
    change_summary?: string;
  }) => {
    if (!orderEditingInDocumentEditor) return;
    try {
      if (payload.order_id === null) {
        const detachedDocument = payload.id
          ? await updateDocumentApi(payload.id, {
              title: payload.title,
              content_json: payload.content_json,
              content_html: payload.content_html,
              page_size: payload.page_size,
              orientation: payload.orientation,
              margin_top: payload.margin_top,
              margin_bottom: payload.margin_bottom,
              margin_left: payload.margin_left,
              margin_right: payload.margin_right,
              incrementVersion: true,
              change_summary: payload.change_summary
            })
          : await createDocumentApi({
              title: payload.title,
              content_json: payload.content_json,
              content_html: payload.content_html,
              document_type: 'Administrative Order',
              page_size: payload.page_size,
              orientation: payload.orientation,
              margin_top: payload.margin_top,
              margin_bottom: payload.margin_bottom,
              margin_left: payload.margin_left,
              margin_right: payload.margin_right,
              created_by: 'Current User'
            });
        setOrderEditingInDocumentEditor({
          order: orderEditingInDocumentEditor.order,
          document: detachedDocument
        });
        setToast({ type: 'success', message: 'Duplicate saved as a separate document.' });
        return detachedDocument;
      }

      const result = await saveOrderDocumentFromEditorApi(orderEditingInDocumentEditor.order.id, payload);
      setOrderEditingInDocumentEditor({
        order: orderEditingInDocumentEditor.order,
        document: result.document
      });
      // Update document preview to reflect saved changes
      setDocumentPreview({ order: orderEditingInDocumentEditor.order, html: result.document.content_html || payload.content_html });
      setToast({ type: 'success', message: 'Order document saved locally. Order remains unsigned.' });
      return result.document;
    } catch (error) {
      console.warn('Local save notice:', error);
      const fallbackDoc = {
        ...orderEditingInDocumentEditor.document,
        ...payload,
        updated_at: new Date().toISOString()
      };
      setOrderEditingInDocumentEditor({
        order: orderEditingInDocumentEditor.order,
        document: fallbackDoc
      });
      // Also update preview on fallback save
      setDocumentPreview({ order: orderEditingInDocumentEditor.order, html: fallbackDoc.content_html });
      setToast({ type: 'success', message: 'Order document saved locally. Order remains unsigned.' });
      return fallbackDoc;
    }
  };

  const [search, setSearch] = useState('');
  const [recordType, setRecordType] = useState('');
  const [subtypeFilter, setSubtypeFilter] = useState('');
  const [personnelFilter, setPersonnelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [orderNumberFilter, setOrderNumberFilter] = useState('');
  const [seriesFilter, setSeriesFilter] = useState('');
  const [purposeFilter, setPurposeFilter] = useState('');
  const [fileFilter, setFileFilter] = useState('');
  const [createdByFilter, setCreatedByFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [effectiveDateFrom, setEffectiveDateFrom] = useState('');
  const [effectiveDateTo, setEffectiveDateTo] = useState('');
  const [signedDateFrom, setSignedDateFrom] = useState('');
  const [signedDateTo, setSignedDateTo] = useState('');
  const [releasedDateFrom, setReleasedDateFrom] = useState('');
  const [releasedDateTo, setReleasedDateTo] = useState('');
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(10);

  const [orderNumber, setOrderNumber] = useState('');
  const [orderSeries, setOrderSeries] = useState<OrderSeries>('SO');
  const [purposeCode, setPurposeCode] = useState<OrderPurposeCode>('DES');
  const [subject, setSubject] = useState('');
  const [issuedDate, setIssuedDate] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [status, setStatus] = useState<OrderDocumentStatus>('Draft');
  // Keep the legacy field names for saved orders: signatory is the upper-right certifying official,
  // and certifyingOfficial is the lower-left signatory.
  const [signatory, setSignatory] = useState('PBGEN BENJAMIN H ACORDA');
  const [signatoryTitle, setSignatoryTitle] = useState('Director, ITMS');
  const [certifyingOfficial, setCertifyingOfficial] = useState(DEFAULT_CERTIFYING_OFFICIAL);
  const [certifyingOfficialRank, setCertifyingOfficialRank] = useState(DEFAULT_CERTIFYING_OFFICIAL_RANK);
  const [certifyingOfficialPosition, setCertifyingOfficialPosition] = useState(DEFAULT_CERTIFYING_OFFICIAL_POSITION);
  const [affectedPersonnelCount, setAffectedPersonnelCount] = useState(1);
  const [selectedPersonnelIds, setSelectedPersonnelIds] = useState<string[]>([]);
  const [personnelRoleAssignments, setPersonnelRoleAssignments] = useState<Record<string, OrderPersonnelRoleCode>>({});
  const [personnelSearch, setPersonnelSearch] = useState('');
  const [personnelUnitFilter, setPersonnelUnitFilter] = useState('');
  const [showSelectedPersonnelOnly, setShowSelectedPersonnelOnly] = useState(false);
  const [description, setDescription] = useState('');
  const [purposeData, setPurposeData] = useState<Record<string, string>>({});
  const [orderError, setOrderError] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  // Legacy DOCX actions remain available internally for compatibility with old records.
  const [uploadingOrderFile, setUploadingOrderFile] = useState(false);
  const [uploadingSignedDocument, setUploadingSignedDocument] = useState(false);
  const [orderWizardStep, setOrderWizardStep] = useState(1);
  const today = new Date();
  const [calendarMonth, setCalendarMonth] = useState(today.getMonth());
  const [calendarYear, setCalendarYear] = useState(today.getFullYear());
  const [calendarPersonnel, setCalendarPersonnel] = useState('');
  const [calendarLeaveType, setCalendarLeaveType] = useState('');
  const [isLeaveExportOpen, setIsLeaveExportOpen] = useState(false);
  const [leaveExportScope, setLeaveExportScope] = useState<'current' | 'all'>('current');

  const selectedOrderStatus = selectedOrder ? normalizedOrderStatus(selectedOrder) : null;
  const revokedReturnStatus = orderHistory.find(event => event.toStatus === 'Revoked' && event.fromStatus)?.fromStatus || 'For Approval';
  const purposeDefinition = getOrderPurposeDefinition(purposeCode);
  const defaultPersonnelRole = purposeDefinition?.personnelRoles[0]?.code || 'affected';
  const unitOptions = useMemo(() => Array.from(new Set(personnelList.flatMap(person => [person.sub_unit, person.division, person.unitCategory].filter(Boolean) as string[]))).sort().map(value => ({ value, label: value })), [personnelList]);
  const renderPurposeField = (field: NonNullable<typeof purposeDefinition>['fields'][number]) => {
    const value = purposeData[field.key] || '';
    const fieldClass = 'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100';
    const help = ORDER_FIELD_HELP[field.key];
    const helpText = help && <span className="mt-1 block text-xs text-slate-500">{help}</span>;
    if (field.type === 'textarea') return <label key={field.key} className="md:col-span-2"><span className="mb-1.5 block text-sm font-medium text-slate-700">{field.label}{field.required && ' *'}</span><textarea required={field.required} value={value} onChange={event => updatePurposeField(field.key, event.target.value)} rows={4} className={fieldClass} />{helpText}</label>;
    if (field.type === 'select') return <label key={field.key}><span className="mb-1.5 block text-sm font-medium text-slate-700">{field.label}{field.required && ' *'}</span><select required={field.required} value={value} onChange={event => updatePurposeField(field.key, event.target.value)} className={fieldClass}><option value="">Choose {field.label.toLowerCase()}</option>{(field.key === 'leaveType' ? LEAVE_TYPES : []).map(option => <option key={option} value={option}>{option}</option>)}</select>{helpText}</label>;
    if (field.type === 'unit') return <label key={field.key}><span className="mb-1.5 block text-sm font-medium text-slate-700">{field.label}{field.required && ' *'}</span><input required={field.required} list={`order-units-${field.key}`} value={value} onChange={event => updatePurposeField(field.key, event.target.value)} placeholder="Search or enter a unit" className={fieldClass} /><datalist id={`order-units-${field.key}`}>{unitOptions.map(option => <option key={option.value} value={option.value} />)}</datalist>{helpText}</label>;
    return <label key={field.key}><span className="mb-1.5 block text-sm font-medium text-slate-700">{field.label}{field.required && ' *'}</span><input required={field.required} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'} value={value} onChange={event => updatePurposeField(field.key, event.target.value)} className={fieldClass} />{helpText}</label>;
  };
  const editingOrderLocked = !!editingOrder && LOCKED_ORDER_STATUSES.has(status);
  const requiresFullMetadata = true;

  useEffect(() => {
    let active = true;
    if (!selectedOrder) {
      setOrderHistory([]);
      return () => { active = false; };
    }
    fetchOrderStatusHistory(selectedOrder.id)
      .then(history => { if (active) setOrderHistory(history); })
      .catch(() => { if (active) setOrderHistory([]); });
    return () => { active = false; };
  }, [selectedOrder?.id]);

  const activeSelectedOrderId = selectedOrder?.id;
  useEffect(() => {
    if (!activeSelectedOrderId) return;
    const refreshedOrder = ordersList.find(order => order.id === activeSelectedOrderId);
    if (refreshedOrder) setSelectedOrder(refreshedOrder);
  }, [ordersList, activeSelectedOrderId]);

  const personnelNames = useMemo(
    () => new Map(personnelList.map((person) => [person.id, `${person.rank} ${person.fullName}`])),
    [personnelList],
  );

  const filteredPersonnel = useMemo(() => {
    const query = personnelSearch.trim().toLowerCase();
    return personnelList.filter(person => {
      const matchesQuery = !query || [
        person.fullName,
        person.firstName,
        person.lastName,
        person.rank,
        person.badgeNo,
        person.sub_unit,
        person.division,
        person.unitCategory
      ].filter(Boolean).join(' ').toLowerCase().includes(query);
      const matchesUnit = !personnelUnitFilter || [person.sub_unit, person.division, person.unitCategory].includes(personnelUnitFilter);
      const matchesSelected = !showSelectedPersonnelOnly || selectedPersonnelIds.includes(person.id);
      return matchesQuery && matchesUnit && matchesSelected;
    });
  }, [personnelList, personnelSearch, personnelUnitFilter, showSelectedPersonnelOnly, selectedPersonnelIds]);

  const selectedPersonnel = useMemo(
    () => selectedPersonnelIds.map(id => personnelList.find(person => person.id === id)).filter(Boolean),
    [personnelList, selectedPersonnelIds]
  );

  const generatedOrderNumberPreview = issuedDate
    ? `ITMS-${orderSeries}-${purposeCode}-${issuedDate.slice(0, 4)}-####`
    : 'Select an issued date to preview the order number';

  const calendarLeaves = leaveList;

  const LEAVE_EXPORT_COLUMNS = useMemo(() => [
    { key: 'rank', label: 'Rank' },
    { key: 'fullName', label: 'Full Name' },
    { key: 'badgeNo', label: 'Badge No.' },
    { key: 'sub_unit', label: 'Sub-Unit' },
    { key: 'leaveType', label: 'Leave Type' },
    { key: 'startDate', label: 'Start Date' },
    { key: 'endDate', label: 'End Date' },
    { key: 'days', label: 'Days' },
    { key: 'status', label: 'Status' },
    { key: 'purpose', label: 'Purpose / Remarks' }
  ], []);

  const personnelMap = useMemo(() => {
    return new Map(personnelList.map(p => [p.id, p]));
  }, [personnelList]);

  const leaveExportRows = useMemo(() => {
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const monthStart = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-01`;
    const monthEnd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const filtered = calendarLeaves.filter(l => {
      if (leaveExportScope === 'current') {
        const leaveStart = l.startDate;
        const leaveEnd = l.endDate || l.startDate;
        const overlapsMonth = leaveStart <= monthEnd && leaveEnd >= monthStart;
        if (!overlapsMonth) return false;
        if (calendarPersonnel && l.personnelId !== calendarPersonnel) return false;
        if (calendarLeaveType && getLeaveTypePresentation(l.leaveType).value !== calendarLeaveType) return false;
      }
      return true;
    });

    return filtered.map(l => {
      const p = personnelMap.get(l.personnelId);
      const start = l.startDate || '';
      const end = l.endDate || start;
      const days = typeof l.days === 'number' && l.days > 0
        ? l.days
        : typeof l.daysCount === 'number' && l.daysCount > 0
          ? l.daysCount
          : (start && end ? Math.max(1, Math.floor((Date.parse(end) - Date.parse(start)) / 86400000) + 1) : 1);

      return {
        id: l.id,
        rank: p?.rank || 'PNP',
        fullName: p?.fullName || 'Personnel',
        badgeNo: p?.badgeNo || '—',
        sub_unit: p?.sub_unit || p?.division || 'HQ',
        leaveType: l.leaveType || 'Leave',
        startDate: start,
        endDate: end,
        days,
        status: l.status || 'Approved',
        purpose: l.purpose || '—'
      };
    });
  }, [calendarLeaves, leaveExportScope, calendarMonth, calendarYear, calendarPersonnel, calendarLeaveType, personnelMap]);

  const leaveExportTitle = leaveExportScope === 'current'
    ? `PNP ITMS Leave Schedule — ${MONTH_NAMES[calendarMonth]} ${calendarYear}`
    : 'PNP ITMS Leave Records Master Roster';

  const leaveExportControls = (
    <div className="flex flex-wrap items-center gap-1.5 ml-auto sm:ml-2">
      <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">Scope:</span>
      <button
        type="button"
        onClick={() => setLeaveExportScope('current')}
        className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors ${
          leaveExportScope === 'current'
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        {MONTH_NAMES[calendarMonth]} {calendarYear}
      </button>
      <button
        type="button"
        onClick={() => setLeaveExportScope('all')}
        className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors ${
          leaveExportScope === 'all'
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        All Records ({calendarLeaves.length})
      </button>
    </div>
  );

  const resetOrderForm = () => {
    setEditingOrder(null);
    setOrderNumber('');
    setOrderSeries('SO');
    setPurposeCode('DES');
    setSubject('');
    setIssuedDate('');
    setEffectiveDate('');
    setStatus('Draft');
    setSignatory('PBGEN BENJAMIN H ACORDA');
    setSignatoryTitle('Director, ITMS');
    setCertifyingOfficial(DEFAULT_CERTIFYING_OFFICIAL);
    setCertifyingOfficialRank(DEFAULT_CERTIFYING_OFFICIAL_RANK);
    setCertifyingOfficialPosition(DEFAULT_CERTIFYING_OFFICIAL_POSITION);
    setAffectedPersonnelCount(1);
    setSelectedPersonnelIds([]);
    setPersonnelRoleAssignments({});
    setPersonnelSearch('');
    setPersonnelUnitFilter('');
    setShowSelectedPersonnelOnly(false);
    setDescription('');
    setPurposeData({});
    setOrderError('');
    setOrderWizardStep(1);
  };

  const openOrderEdit = (order: OrderRecord) => {
    setSelectedOrder(null);
    setEditingOrder(order);
    setOrderNumber(order.orderNumber || order.orderNo || '');
    setOrderSeries(legacySeriesFromOrder(order));
    setPurposeCode(legacyPurposeFromOrder(order));
    setSubject(order.subject || '');
    setIssuedDate(order.issuedDate || '');
    setEffectiveDate(order.effectiveDate || '');
    setStatus(normalizedOrderStatus(order));
    setSignatory(order.signatory || 'PBGEN BENJAMIN H ACORDA');
    setSignatoryTitle(order.signatoryTitle || 'Director, ITMS');
    setCertifyingOfficial(order.certifyingOfficial || DEFAULT_CERTIFYING_OFFICIAL);
    setCertifyingOfficialRank(order.certifyingOfficialRank || DEFAULT_CERTIFYING_OFFICIAL_RANK);
    setCertifyingOfficialPosition(order.certifyingOfficialPosition || DEFAULT_CERTIFYING_OFFICIAL_POSITION);
    setAffectedPersonnelCount(order.affectedPersonnelCount || order.personnelIds?.length || 1);
    setSelectedPersonnelIds(order.personnelIds || []);
    setPersonnelRoleAssignments(Object.fromEntries(
      (order.personnelInvolvement || order.personnelIds?.map((personnelId, index) => ({ personnelId, role: 'affected' as const, sequence: index + 1 })) || [])
        .map(involvement => [involvement.personnelId, involvement.role])
    ));
    setPersonnelSearch('');
    setPersonnelUnitFilter('');
    setShowSelectedPersonnelOnly(false);
    setDescription(order.description || '');
    setPurposeData(Object.fromEntries(Object.entries(order.purposeData || {}).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : String(value ?? '')])));
    setOrderWizardStep(1);
    setOrderFormOpen(true);
  };

  const toggleOrderPersonnel = (personnelId: string) => {
    setSelectedPersonnelIds(prev => (
      prev.includes(personnelId)
        ? prev.filter(id => id !== personnelId)
        : [...prev, personnelId]
    ));
    setPersonnelRoleAssignments(previous => {
      if (previous[personnelId]) {
        const next = { ...previous };
        delete next[personnelId];
        return next;
      }
      return { ...previous, [personnelId]: defaultPersonnelRole };
    });
  };

  const toggleAllFilteredPersonnel = () => {
    const filteredIds = filteredPersonnel.map(person => person.id);
    const allSelected = filteredIds.length > 0 && filteredIds.every(id => selectedPersonnelIds.includes(id));
    setSelectedPersonnelIds(previous => allSelected
      ? previous.filter(id => !filteredIds.includes(id))
      : Array.from(new Set([...previous, ...filteredIds]))
    );
    setPersonnelRoleAssignments(previous => {
      const next = { ...previous };
      if (allSelected) {
        filteredIds.forEach(id => delete next[id]);
      } else {
        filteredIds.forEach(id => { if (!next[id]) next[id] = defaultPersonnelRole; });
      }
      return next;
    });
  };

  const updateOrderPurpose = (value: string) => {
    const nextPurpose = value as OrderPurposeCode;
    const nextDefinition = getOrderPurposeDefinition(nextPurpose);
    const fallbackRole = nextDefinition?.personnelRoles[0]?.code || 'affected';
    setPurposeCode(nextPurpose);
    setPurposeData(previous => Object.fromEntries(
      (nextDefinition?.fields || []).map(field => [field.key, previous[field.key] || ''])
    ));
    setPersonnelRoleAssignments(previous => Object.fromEntries(
      Object.keys(previous).map(personnelId => {
        const currentRole = previous[personnelId];
        const roleStillAllowed = nextDefinition?.personnelRoles.some(role => role.code === currentRole);
        return [personnelId, roleStillAllowed ? currentRole : fallbackRole];
      })
    ));
  };

  const updatePurposeField = (key: string, value: string) => {
    setPurposeData(previous => ({ ...previous, [key]: value }));
  };

  const validateOrderWizardStep = () => {
    setOrderError('');
    if (orderWizardStep === 1 && (!orderSeries || !purposeCode)) {
      setOrderError('Choose an order series and purpose to continue.');
      return false;
    }
    if (orderWizardStep === 2 && (!subject.trim() || !issuedDate || !effectiveDate)) {
      setOrderError('Enter the order subject, date issued, and effective date to continue.');
      return false;
    }
    if (orderWizardStep === 3) {
      const missingFields = purposeDefinition?.fields.filter(field => field.required && !String(purposeData[field.key] || '').trim()) || [];
      if (missingFields.length) {
        setOrderError(`Complete the required purpose details: ${missingFields.map(field => field.label).join(', ')}.`);
        return false;
      }
    }
    if (orderWizardStep === 4 && (!signatory.trim() || !signatoryTitle.trim() || !certifyingOfficial.trim() || !certifyingOfficialRank.trim() || !certifyingOfficialPosition.trim() || (!editingOrder && selectedPersonnelIds.length === 0))) {
      setOrderError('Select at least one person and complete both official signature blocks.');
      return false;
    }
    return true;
  };

  const submitOrderWizard = (event: FormEvent) => {
    event.preventDefault();
    if (orderWizardStep < 4) {
      if (validateOrderWizardStep()) setOrderWizardStep(previous => previous + 1);
      return;
    }
    void submitOrder(event);
  };

  const rows = useMemo<DashboardRecord[]>(() => {
    const orderRows: DashboardRecord[] = ordersList.map((order) => ({
      kind: 'order',
      id: order.id,
      reference: getOrderNumberDisplay(order),
      recordType: 'Administrative Order',
      subtype: order.purposeCode
        ? formatOrderPurposeLabel(order.purposeCode, order.purposeLabel)
        : order.orderType || order.type || 'Administrative Order',
      title: order.subject,
      personnel: order.personnelIds?.length
        ? order.personnelIds.map(id => {
            if (personnelNames.has(id)) return personnelNames.get(id);
            const snapshotEntry = order.personnelSnapshot?.find(s => s.personnelId === id);
            if (snapshotEntry) {
              return `${snapshotEntry.rank || ''} ${snapshotEntry.fullName || ''}`.trim();
            }
            return 'Unknown personnel';
          }).join(', ')
        : (order.personnelSnapshot?.length
            ? order.personnelSnapshot.map(s => `${s.rank || ''} ${s.fullName || ''}`.trim()).join(', ')
            : `${order.affectedPersonnelCount || 1} personnel`),
      date: order.issuedDate || order.effectiveDate || '',
      status: order.documentStatus || order.status || 'Active',
      source: order,
    }));
    const leaveRows: DashboardRecord[] = calendarLeaves.map((leave) => ({
      kind: 'leave',
      id: leave.id,
      reference: `LEAVE-${leave.id.slice(-6).toUpperCase()}`,
      recordType: 'Leave Calendar',
      subtype: leave.leaveType,
      title: leave.leaveType,
      personnel: personnelNames.get(leave.personnelId) || 'Unknown personnel',
      date: leave.startDate,
      status: leave.status,
      source: leave,
    }));
    return [...orderRows, ...leaveRows].sort((a, b) => b.date.localeCompare(a.date));
  }, [ordersList, calendarLeaves, personnelNames]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const searchableValues = [row.reference, row.recordType, row.subtype, row.title, row.personnel];
      if (row.kind === 'order') searchableValues.push(
        row.source.signatory || '',
        row.source.description || '',
        getOrderNumberDisplay(row.source),
        row.source.series || '',
        row.source.purposeCode || '',
        row.source.fileName || '',
        row.source.generatedDocument?.fileName || '',
        row.source.signedDocument?.fileName || '',
        ...Object.values(row.source.purposeData || {}).map(value => Array.isArray(value) ? value.join(' ') : String(value ?? '')),
        row.source.createdBy || ''
      );
      const matchesSearch = !query || searchableValues
        .some((value) => String(value || '').toLowerCase().includes(query));
      const matchesType = !recordType || row.recordType === recordType;
      const matchesSubtype = !subtypeFilter || row.subtype === subtypeFilter;
      const matchesPersonnel = !personnelFilter
        || (row.kind === 'order' && !!row.source.personnelIds?.includes(personnelFilter))
        || (row.kind === 'leave' && row.source.personnelId === personnelFilter);
      const matchesStatus = !statusFilter || row.status.toLowerCase() === statusFilter.toLowerCase();
      const matchesFrom = !dateFrom || row.date >= dateFrom;
      const matchesTo = !dateTo || row.date <= dateTo;
      if (row.kind === 'leave') return matchesSearch && matchesType && matchesSubtype && matchesPersonnel && matchesStatus && matchesFrom && matchesTo;
      if (row.kind !== 'order') return matchesSearch && matchesType && matchesSubtype && matchesPersonnel && matchesStatus && matchesFrom && matchesTo;
      const order = row.source;
      const issued = order.issuedDate || '';
      const effective = order.effectiveDate || '';
      const signed = order.signedAt || '';
      const released = order.releasedAt || '';
      const orderNumber = getOrderNumberDisplay(order);
      const matchesOrderNumber = !orderNumberFilter || orderNumber.toLowerCase().includes(orderNumberFilter.trim().toLowerCase());
      const matchesSeries = !seriesFilter || order.series === seriesFilter;
      const matchesPurpose = !purposeFilter || order.purposeCode === purposeFilter;
      const hasGenerated = hasGeneratedOrderDocument(order);
      const hasSigned = !!order.signedDocument?.storagePath;
      const matchesFile = !fileFilter
        || (fileFilter === 'generated' && hasGenerated)
        || (fileFilter === 'signed' && hasSigned)
        || (fileFilter === 'both' && hasGenerated && hasSigned)
        || (fileFilter === 'missing-signed' && !hasSigned && !order.issuancePending)
        || (fileFilter === 'missing-generated' && !hasGenerated)
        || (fileFilter === 'none' && !hasGenerated && !hasSigned);
      const matchesCreatedBy = !createdByFilter || order.createdBy === createdByFilter;
      const matchesEffectiveFrom = !effectiveDateFrom || effective >= effectiveDateFrom;
      const matchesEffectiveTo = !effectiveDateTo || effective <= effectiveDateTo;
      const matchesSignedFrom = !signedDateFrom || signed.slice(0, 10) >= signedDateFrom;
      const matchesSignedTo = !signedDateTo || signed.slice(0, 10) <= signedDateTo;
      const matchesReleasedFrom = !releasedDateFrom || released.slice(0, 10) >= releasedDateFrom;
      const matchesReleasedTo = !releasedDateTo || released.slice(0, 10) <= releasedDateTo;
      return matchesSearch && matchesType && matchesSubtype && matchesPersonnel && matchesStatus && matchesFrom && matchesTo
        && matchesOrderNumber && matchesSeries && matchesPurpose && matchesFile && matchesCreatedBy
        && matchesEffectiveFrom && matchesEffectiveTo && matchesSignedFrom && matchesSignedTo && matchesReleasedFrom && matchesReleasedTo;
    });
  }, [rows, search, recordType, subtypeFilter, personnelFilter, statusFilter, orderNumberFilter, seriesFilter, purposeFilter, fileFilter, createdByFilter, dateFrom, dateTo, effectiveDateFrom, effectiveDateTo, signedDateFrom, signedDateTo, releasedDateFrom, releasedDateTo]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredRows.length / orderPageSize));
  const paginatedOrderRows = useMemo(() => {
    const start = (orderPage - 1) * orderPageSize;
    return filteredRows.slice(start, start + orderPageSize);
  }, [filteredRows, orderPage, orderPageSize]);

  const resetFilters = () => {
    setSearch('');
    setRecordType('');
    setSubtypeFilter('');
    setPersonnelFilter('');
    setStatusFilter('');
    setOrderNumberFilter('');
    setSeriesFilter('');
    setPurposeFilter('');
    setFileFilter('');
    setCreatedByFilter('');
    setDateFrom('');
    setDateTo('');
    setEffectiveDateFrom('');
    setEffectiveDateTo('');
    setSignedDateFrom('');
    setSignedDateTo('');
    setReleasedDateFrom('');
    setReleasedDateTo('');
    setOrderPage(1);
  };

  const openRecord = (row: DashboardRecord) => {
    if (row.kind === 'order') setSelectedOrder(row.source);
    if (row.kind === 'leave') setSelectedLeave(row.source);
  };

  const submitOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (editingOrderLocked) {
      setOrderError('Signed, released, archived, and revoked orders are locked. Use the workflow actions to change status.');
      return;
    }
    const requiresFullMetadata = true;
    const fallbackIssuedDate = new Date().toISOString().slice(0, 10);
    const savedIssuedDate = issuedDate || fallbackIssuedDate;
    const savedEffectiveDate = effectiveDate || savedIssuedDate;
    const savedSubject = subject.trim() || `${getOrderPurposeLabel(purposeCode)} order`;
    const missingPersonnelIds = selectedPersonnelIds.filter(id => !personnelNames.has(id));
    if (requiresFullMetadata && (!subject.trim() || !issuedDate || !effectiveDate || !signatory.trim() || !signatoryTitle.trim() || !certifyingOfficial.trim() || !certifyingOfficialRank.trim() || !certifyingOfficialPosition.trim())) {
      setOrderError('Complete all required administrative order fields.');
      return;
    }
    if (missingPersonnelIds.length) {
      setOrderError(`Remove ${missingPersonnelIds.length} personnel reference${missingPersonnelIds.length === 1 ? '' : 's'} that no longer exist.`);
      return;
    }
    if (requiresFullMetadata && !editingOrder && selectedPersonnelIds.length === 0) {
      setOrderError('Select at least one personnel record for a new administrative order.');
      return;
    }
    const personnelInvolvement = selectedPersonnelIds.map((personnelId, index) => ({
      personnelId,
      role: personnelRoleAssignments[personnelId] || defaultPersonnelRole,
      sequence: index + 1
    }));
    const requiredPersonnelRoles = purposeDefinition?.personnelRoles.filter(role => role.required) || [];
    const missingPersonnelRoles = requiredPersonnelRoles.filter(role => !personnelInvolvement.some(entry => entry.role === role.code));
    if (selectedPersonnelIds.length && missingPersonnelRoles.length) {
      setOrderError(`Select personnel for: ${missingPersonnelRoles.map(role => role.label).join(', ')}.`);
      return;
    }
    if (savedEffectiveDate && savedIssuedDate && savedEffectiveDate < savedIssuedDate) {
      setOrderError('The effective date cannot be earlier than the issued date.');
      return;
    }
    setSavingOrder(true);
    setOrderError('');
    try {
      const payload: OrderRecord = {
        id: editingOrder?.id || crypto.randomUUID(),
        personnelIds: selectedPersonnelIds,
        ...(personnelInvolvement.length ? { personnelInvolvement } : {}),
        ...(editingOrder?.orderNumber ? { orderNumber: editingOrder.orderNumber } : {}),
        ...(editingOrder?.issuancePending ? { issuancePending: true } : {}),
        series: orderSeries,
        purposeCode,
        purposeLabel: getOrderPurposeLabel(purposeCode),
        orderType: `${orderSeries} — ${getOrderPurposeLabel(purposeCode)}`,
        subject: savedSubject,
        issuedDate: savedIssuedDate,
        effectiveDate: savedEffectiveDate,
        signatory: signatory.trim(),
        signatoryTitle: signatoryTitle.trim(),
        certifyingOfficial: certifyingOfficial.trim(),
        certifyingOfficialRank: certifyingOfficialRank.trim(),
        certifyingOfficialPosition: certifyingOfficialPosition.trim(),
        affectedPersonnelCount: selectedPersonnelIds.length || affectedPersonnelCount,
        description: description.trim(),
        purposeData,
        status,
        documentStatus: status,
      };
      const savedOrder = editingOrder ? await updateOrder(payload) : await addOrder(payload);
      if (!backendConnected) {
        setSelectedOrder(savedOrder);
        setOrderFormOpen(false);
        resetOrderForm();
        setToast({
          type: 'success',
          message: editingOrder
            ? editingOrder.issuancePending
              ? 'Draft changes saved on this device. Reconnect and save again to issue it and assign its official number.'
              : 'Administrative order updated for this session. Reconnect to persist the changes.'
            : 'Draft saved on this device with its official number pending. Reconnect and save it to issue the order and generate its document.'
        });
        return;
      }

      let generatedOrder: OrderRecord;
      try {
        generatedOrder = await generateOrderDocument(savedOrder.id);
      } catch (error) {
        setSelectedOrder(savedOrder);
        setOrderFormOpen(false);
        resetOrderForm();
        setToast({
          type: 'error',
          message: `Administrative order ${editingOrder ? 'updated' : 'saved'}, but document generation failed. You can retry from the order details. ${error instanceof Error ? error.message : ''}`.trim()
        });
        return;
      }

      setSelectedOrder(generatedOrder);
      setOrderFormOpen(false);
      resetOrderForm();
      setToast({ type: 'success', message: editingOrder ? 'Administrative order updated and document regenerated.' : 'Administrative order saved and document generated.' });
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'Unable to save the order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const openStoredDocument = async (order: OrderRecord, download = false) => {
    try {
      const link = await getOrderDocument(order.id, download);
      if (!link?.url) throw new Error('Document link is unavailable.');
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to open the stored document.' });
    }
  };

  const saveDocumentBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const downloadGeneratedOrderDocument = async (order: OrderRecord, version = order.generatedDocument?.version, previewBlob?: Blob) => {
    const blob = previewBlob || await getGeneratedOrderDocumentContentApi(order.id, version);
    saveDocumentBlob(blob, order.generatedDocument?.fileName || `${getOrderNumberDisplay(order, order.id)}.docx`);
  };

  const downloadGeneratedOrderPdf = async (order: OrderRecord, version = order.generatedDocument?.version) => {
    const blob = await getGeneratedOrderPreviewPdfContentApi(order.id, version);
    const fileName = (order.generatedDocument?.fileName || `${getOrderNumberDisplay(order, order.id)}.docx`).replace(/\.docx$/i, '.pdf');
    saveDocumentBlob(blob, fileName);
  };

  const viewGeneratedOrderDocument = async (order: OrderRecord) => {
    if (!order.generatedDocument?.storagePath) {
      setToast({ type: 'error', message: 'This order has no generated DOCX on the server.' });
      return;
    }
    setLoadingDocumentPreview(true);
    try {
      try {
        const preview = await getGeneratedOrderPreviewPdfApi(order.id, false, order.generatedDocument.version);
        if (!preview.url) throw new Error('Generated order PDF preview is unavailable.');
        setGeneratedPreview({ order, pdfUrl: preview.url, version: preview.version || order.generatedDocument.version });
      } catch {
        const docxBlob = await getGeneratedOrderDocumentContentApi(order.id, order.generatedDocument.version);
        setGeneratedPreview({ order, docxBlob, version: order.generatedDocument.version });
      }
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to preview the generated order.' });
    } finally {
      setLoadingDocumentPreview(false);
    }
  };

  const viewOrderDraft = async (order: OrderRecord) => {
    if (!getOfficialOrderNumber(order)) {
      setToast({ type: 'error', message: 'Issue this draft first to assign its official order number before previewing its document.' });
      return;
    }
    setLoadingDocumentPreview(true);
    try {
      try {
        const raw = localStorage.getItem('pais.local_order_documents.v1');
        if (raw) {
          const map = JSON.parse(raw);
          // Browser-local editor changes take precedence in the draft preview.
          if (map[order.id]?.content_html) {
            setDocumentPreview({ order, html: DOMPurify.sanitize(map[order.id].content_html) });
            return;
          }
        }
      } catch {}

      // Start a draft from order fields if this browser has no saved edit.
      const canonicalHtml = buildCanonicalOrderDocumentHtml(order, { personnelMap: personnelNames });
      setDocumentPreview({ order, html: DOMPurify.sanitize(canonicalHtml) });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to preview the local draft.' });
    } finally {
      setLoadingDocumentPreview(false);
    }
  };

  const removeOrderDocument = async (order: OrderRecord) => {
    try {
      const updated = await deleteOrderDocument(order.id);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: 'Order document removed.' });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to remove the order document.' });
    }
  };

  const replaceOrderDocument = async (file?: File) => {
    if (!selectedOrder || !file) return;
    if (!canEdit || LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '')) return;
    if (!file.name.toLowerCase().endsWith('.docx')) {
      setToast({ type: 'error', message: 'Only Microsoft Word .docx files are accepted.' });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setToast({ type: 'error', message: 'The DOCX file must be 25 MB or smaller.' });
      return;
    }
    if (!window.confirm(`Replace the current document with “${file.name}”?`)) return;
    setUploadingOrderFile(true);
    try {
      const updated = await uploadOrderDocument(selectedOrder.id, file);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: 'Order document replaced successfully.' });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to replace the order document.' });
    } finally {
      setUploadingOrderFile(false);
    }
  };

  const openSignedOrderDocument = async (order: OrderRecord, download = false) => {
    try {
      const link = await getSignedOrderDocument(order.id, download);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to open the approved order copy.' });
    }
  };

  const regenerateSelectedOrderDocument = async (order: OrderRecord, viewAfter = false) => {
    if (!canEdit || LOCKED_ORDER_STATUSES.has(normalizedOrderStatus(order))) return;
    setRegeneratingDocument(true);
    try {
      const updated = await generateOrderDocument(order.id);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: 'Generated order document regenerated successfully.' });
      if (viewAfter) await viewGeneratedOrderDocument(updated);
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to regenerate the order document.' });
    } finally {
      setRegeneratingDocument(false);
    }
  };

  const replaceSignedOrderDocument = async (file?: File) => {
    if (!selectedOrder || !file) return;
    if (!canEdit || LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '')) return;
    const accepted = ['image/jpeg', 'image/png', 'image/webp'];
    if (!accepted.includes(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      setToast({ type: 'error', message: 'Approved order copies must be JPEG, PNG, or WEBP images.' });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setToast({ type: 'error', message: 'The approved order copy must be 25 MB or smaller.' });
      return;
    }
    setUploadingSignedDocument(true);
    try {
      const updated = await uploadSignedOrderDocument(selectedOrder.id, file);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: updated.signedDocument?.version && updated.signedDocument.version > 1 ? 'Approved order copy replaced successfully.' : 'Approved order copy uploaded successfully.' });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to upload the approved order copy.' });
    } finally {
      setUploadingSignedDocument(false);
    }
  };

  const removeSignedOrderDocument = async (order: OrderRecord) => {
    try {
      const updated = await deleteSignedOrderDocument(order.id);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: 'Approved order copy removed.' });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to remove the approved order copy.' });
    }
  };

  const transitionSelectedOrder = async (nextStatus: OrderDocumentStatus) => {
    if (!selectedOrder) return;
    if (nextStatus === 'Revoked' && selectedOrderStatus !== 'Revoked') {
      setRevokeReason('');
      setRevokeDialogOpen(true);
      return;
    }
    try {
      const updated = await transitionOrderStatus(selectedOrder.id, nextStatus);
      setSelectedOrder(updated);
      setToast({ type: 'success', message: `Order moved to ${nextStatus}.` });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to change order status.' });
    }
  };

  const confirmRevokeOrder = async () => {
    if (!selectedOrder) return;
    setSubmittingRevoke(true);
    try {
      const updated = await transitionOrderStatus(selectedOrder.id, 'Revoked', revokeReason.trim());
      setSelectedOrder(updated);
      setRevokeDialogOpen(false);
      setRevokeReason('');
      setToast({ type: 'success', message: 'Order revoked successfully.' });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to revoke the order.' });
    } finally {
      setSubmittingRevoke(false);
    }
  };

  const openRestoreOrder = () => {
    if (!selectedOrder || selectedOrderStatus !== 'Revoked') return;
    setRestoreReason('');
    setRestoreDialogOpen(true);
  };

  const confirmRestoreOrder = async () => {
    if (!selectedOrder) return;
    setSubmittingRestore(true);
    try {
      const updated = await restoreOrderStatus(selectedOrder.id, restoreReason.trim());
      setSelectedOrder(updated);
      const history = await fetchOrderStatusHistory(updated.id).catch(() => orderHistory);
      setOrderHistory(history);
      setRestoreDialogOpen(false);
      setRestoreReason('');
      setToast({ type: 'success', message: `Order restored to ${normalizedOrderStatus(updated)}.` });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to restore the order.' });
    } finally {
      setSubmittingRestore(false);
    }
  };

  const handleLeaveSubmit = async (leave: LeaveRecord) => {
    if (editingLeave) {
      await updateCalendarLeave(leave);
      setToast({ type: 'success', message: 'Leave record updated on the calendar.' });
    } else {
      await createCalendarLeave(leave);
      setToast({ type: 'success', message: 'Leave record saved and added to the calendar.' });
    }
    setLeaveFormOpen(false);
    setEditingLeave(null);
  };

  const openLeaveEdit = (leave: LeaveRecord) => {
    setSelectedLeave(null);
    setEditingLeave(leave);
    setLeaveFormOpen(true);
  };

  const removeRecord = async (kind: 'order' | 'leave', id: string, label: string) => {
    // The confirmation is a separate modal. Close the details modal first so
    // deleting never leaves two scroll-locking overlays mounted together.
    if (kind === 'order') setSelectedOrder(null);
    if (kind === 'leave') setSelectedLeave(null);
    setDeleteTarget({ kind, id, label });
  };

  const confirmDeleteRecord = async () => {
    if (!deleteTarget) return;
    setSubmittingDelete(true);
    try {
      if (deleteTarget.kind === 'order') await deleteOrder(deleteTarget.id);
      if (deleteTarget.kind === 'leave') await deleteCalendarLeave(deleteTarget.id);
      setSelectedOrder(null);
      setSelectedLeave(null);
      setDeleteTarget(null);
      setToast({ type: 'success', message: `${deleteTarget.label} deleted successfully.` });
    } catch (error) {
      setToast({ type: 'error', message: error instanceof Error ? error.message : `Unable to delete ${deleteTarget.label}.` });
    } finally {
      setSubmittingDelete(false);
    }
  };

  const stats = [
    { label: 'All records', value: rows.length, icon: ClipboardList },
    { label: 'Administrative orders', value: ordersList.length, icon: FileText },
    { label: 'Generated orders', value: ordersList.filter(hasGeneratedOrderDocument).length, icon: FileText },
    { label: 'Approved Orders', value: ordersList.filter(order => !!order.signedDocument?.storagePath).length, icon: Upload },
    { label: 'Orders for Approval', value: ordersList.filter(order => !order.issuancePending && !order.signedDocument?.storagePath && !['Archived', 'Revoked'].includes(normalizedOrderStatus(order))).length, icon: Upload },
    { label: 'Award orders', value: ordersList.filter(order => order.purposeCode === 'AW').length, icon: Award },
    { label: 'Scheduled leaves', value: calendarLeaves.length, icon: CalendarDays },
  ];
  const activeFilterCount = [
    search, recordType, subtypeFilter, personnelFilter, statusFilter,
    orderNumberFilter, seriesFilter, purposeFilter, fileFilter, createdByFilter,
    dateFrom, dateTo, effectiveDateFrom, effectiveDateTo, signedDateFrom,
    signedDateTo, releasedDateFrom, releasedDateTo
  ].filter(Boolean).length;

  return (
    <div className="module-page records-module orders-page mx-auto w-full max-w-[1600px] space-y-5">
      <PageHeader
        title={activeView === 'list' ? 'Orders & Leave' : activeView === 'calendar' ? 'Leave Calendar' : 'Document Templates'}
        description={activeView === 'list'
              ? 'Search and review Administrative Orders, including Award orders, and scheduled leaves in one place.'
              : activeView === 'calendar'
                ? 'A visual overview of approved leave schedules. Leave dates are encoded through the separate form.'
                : 'Open fixed-format templates, edit allowed fields, and autofill personnel details from system records.'}
        actions={<div className="flex flex-wrap gap-2">
          {activeView === 'calendar' ? (
            <>
              <button type="button" onClick={() => setActiveView('list')} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Back to All Orders
              </button>
              <button
                type="button"
                onClick={() => setIsLeaveExportOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors"
              >
                <Download size={17} className="text-slate-500" /> Export Leave Records
              </button>
              {canEdit && (
                <button type="button" onClick={() => { setEditingLeave(null); setLeaveFormOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
                  <Plus size={17} /> Add Leave Record
                </button>
              )}
            </>
          ) : activeView === 'templates' ? (
            <button type="button" onClick={() => setActiveView('list')} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Back to All Orders
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setActiveView('calendar')} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <CalendarDays size={17} /> View Leave Calendar
              </button>
              {canEdit && (
                <button type="button" onClick={() => setSelectorOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
                  <Plus size={17} /> New Record
                </button>
              )}
            </>
          )}
        </div>}
      />

      {activeView === 'templates' ? (
        <DocumentTemplatePanel personnel={personnelList} />
      ) : activeView === 'calendar' ? (
        <LeaveCalendar
          leaves={calendarLeaves}
          personnel={personnelList}
          month={calendarMonth}
          year={calendarYear}
          personnelFilter={calendarPersonnel}
          leaveTypeFilter={calendarLeaveType}
          onMonthChange={(month, year) => { setCalendarMonth(month); setCalendarYear(year); }}
          onPersonnelFilterChange={setCalendarPersonnel}
          onLeaveTypeFilterChange={setCalendarLeaveType}
          onSelectLeave={setSelectedLeave}
          onExport={() => setIsLeaveExportOpen(true)}
        />
      ) : (
        <>
          <dl className="records-summary orders-summary" aria-label="Administrative record summary">
            {stats.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>

          <section className="record-section">
            <div className="module-search-toolbar">
              <label className="module-search-input">
                <span className="sr-only">Search records</span>
                <Search size={17} aria-hidden="true" />
                <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search order number, title, or personnel…" />
              </label>
              <span className="module-result-count">{filteredRows.length} records</span>
              <button type="button" onClick={resetFilters} disabled={activeFilterCount === 0} className="module-reset">
                <RotateCcw size={15} /> Reset{activeFilterCount > 0 && ` (${activeFilterCount})`}
              </button>
            </div>
            <details className="module-filter-disclosure">
              <summary><Filter size={15} /> Filter records {activeFilterCount > 0 && <span className="module-filter-count">{activeFilterCount} active</span>}<ChevronRight size={15} className="records-disclosure-chevron" /></summary>
              <div className="module-filter-fields grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <SearchableSelect label="Record type" value={recordType} onChange={setRecordType} placeholder="All record types" options={['Administrative Order', 'Leave Calendar'].map((value) => ({ value, label: value }))} />
              <SearchableSelect
                label="Order / leave type"
                value={subtypeFilter}
                onChange={setSubtypeFilter}
                placeholder="All types"
                options={Array.from(new Set([
                  ...ORDER_PURPOSE_OPTIONS.map(option => `${option.value} — ${option.label.replace(`${option.value} — `, '')}`),
                  ...rows.map(row => row.subtype)
                ])).sort().map((value) => ({ value, label: value }))}
              />
              <SearchableSelect label="Personnel" value={personnelFilter} onChange={setPersonnelFilter} placeholder="All personnel" options={personnelList.map((person) => ({ value: person.id, label: `${person.rank} ${person.fullName}`, description: person.badgeNo || person.division }))} />
              <SearchableSelect label="Status" value={statusFilter} onChange={setStatusFilter} placeholder="All statuses" options={ORDER_STATUSES.map((value) => ({ value, label: value }))} />
              <label>
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Date from</span>
                <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              </label>
              <label>
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Date to</span>
                <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              </label>
            </div>
            </details>
            {(recordType === '' || recordType === 'Administrative Order') && (
              <details className="module-filter-disclosure">
                <summary><FileText size={15} /> Advanced order filters<ChevronRight size={15} className="records-disclosure-chevron" /></summary>
                <div className="module-filter-fields grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  <label>
                    <span className="mb-1.5 block text-sm font-medium text-slate-700">Order number</span>
                    <input value={orderNumberFilter} onChange={event => setOrderNumberFilter(event.target.value)} placeholder="ITMS-SO-DES-2026-0001" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
                  </label>
                  <SearchableSelect label="Series" value={seriesFilter} onChange={setSeriesFilter} placeholder="All series" options={ORDER_SERIES_OPTIONS.map(option => ({ value: option.value, label: option.label }))} />
                  <SearchableSelect label="Purpose code" value={purposeFilter} onChange={setPurposeFilter} placeholder="All purposes" options={ORDER_PURPOSE_OPTIONS.map(option => ({ value: option.value, label: option.label }))} />
                  <SearchableSelect label="Document availability" value={fileFilter} onChange={setFileFilter} placeholder="All document states" options={[
                    { value: 'generated', label: 'Has generated order' },
                    { value: 'signed', label: 'Has approved order copy' },
                    { value: 'both', label: 'Has generated and approved order' },
                    { value: 'missing-signed', label: 'Orders for Approval' },
                    { value: 'missing-generated', label: 'Missing generated order' },
                    { value: 'none', label: 'Missing both documents' }
                  ]} />
                  <SearchableSelect label="Created by" value={createdByFilter} onChange={setCreatedByFilter} placeholder="All creators" options={Array.from(new Set(ordersList.map(order => order.createdBy).filter(Boolean) as string[])).sort().map(value => ({ value, label: value }))} />
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Effective from</span><input type="date" value={effectiveDateFrom} onChange={event => setEffectiveDateFrom(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Effective to</span><input type="date" value={effectiveDateTo} onChange={event => setEffectiveDateTo(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Approved from</span><input type="date" value={signedDateFrom} onChange={event => setSignedDateFrom(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Approved to</span><input type="date" value={signedDateTo} onChange={event => setSignedDateTo(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Released from</span><input type="date" value={releasedDateFrom} onChange={event => setReleasedDateFrom(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Released to</span><input type="date" value={releasedDateTo} onChange={event => setReleasedDateTo(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                </div>
              </details>
            )}
          </section>

          <section className="record-section">
            <div className="record-section-header">
              <div>
                <h2 className="font-bold text-slate-900">Order records</h2>
                <p className="text-sm text-slate-500">{filteredRows.length} of {rows.length} records</p>
              </div>
            </div>
            <div className="module-table-scroll">
              <table className="record-table min-w-[980px]">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Order</th>
                    <th className="px-5 py-3">Order details</th>
                    <th className="px-5 py-3">Selected Personnel</th>
                    <th className="px-5 py-3">Dates</th>
                    <th className="px-5 py-3">Documents</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedOrderRows.map((row) => (
                    <tr key={`${row.kind}-${row.id}`} className="transition hover:bg-blue-50/40">
                      <td className="px-5 py-4 align-top">
                        <p className="font-mono text-sm font-bold tracking-tight text-blue-800" title={row.reference}>
                          {row.kind === 'order' ? formatOrderReference(row.reference) : row.reference}
                        </p>
                        {row.kind === 'order' && <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{row.source.series || 'Order'}</p>}
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold leading-5 text-slate-900">{row.title}</p>
                        <p className="mt-1 text-xs leading-4 text-slate-500">{row.kind === 'order' ? row.subtype : `${row.recordType} · ${row.subtype}`}</p>
                      </td>
                      <td className="max-w-[220px] px-5 py-4 align-top text-sm text-slate-700">
                        <p className="line-clamp-2 leading-5">{row.personnel.split(',')[0]}</p>
                        {row.kind === 'order' && (row.source.personnelIds?.length || row.source.affectedPersonnelCount || 1) > 1 && (
                          <p className="mt-1 text-xs font-semibold text-blue-700">+ {(row.source.personnelIds?.length || row.source.affectedPersonnelCount || 1) - 1} more</p>
                        )}
                      </td>
                      <td className="px-5 py-4 align-top text-sm text-slate-700">
                        {row.kind === 'leave' ? formatDateRange(row.source.startDate, row.source.endDate) : (
                          <div className="space-y-1.5 whitespace-nowrap"><p><span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Issued</span>{formatDate(row.source.issuedDate)}</p><p className="text-xs text-slate-500"><span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Effective</span>{formatDate(row.source.effectiveDate)}</p></div>
                        )}
                      </td>
                      <td className="px-5 py-4 align-top text-xs text-slate-600">
                        {row.kind === 'order' ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1.5">
                              {hasGeneratedOrderDocument(row.source) && <span className="rounded-full bg-teal-50 px-2 py-1 font-semibold text-teal-700">Generated</span>}
                              {row.source.fileName && <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold text-slate-600">Legacy DOCX</span>}
                              {row.source.signedDocument?.storagePath && <span className="rounded-full bg-blue-50 px-2 py-1 font-semibold text-blue-700">Approved</span>}
                              {!hasGeneratedOrderDocument(row.source) && !row.source.fileName && <span className="text-slate-400">No generated order</span>}
                            </div>
                            {row.source.issuancePending
                              ? <p className="font-medium text-slate-500">Draft · official number pending</p>
                              : !row.source.signedDocument?.storagePath && <p className="font-medium text-amber-700">Orders for Approval</p>}
                            {row.source.signedAt && <p>Approved: {formatDate(row.source.signedAt)}</p>}{row.source.releasedAt && <p>Released: {formatDate(row.source.releasedAt)}</p>}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-5 py-4 align-top"><span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"><span className="h-1.5 w-1.5 rounded-full bg-slate-500" />{row.status}</span></td>
                      <td className="px-5 py-4 text-right align-top">
                        <button type="button" onClick={() => openRecord(row)} aria-label={`View ${row.reference}`} className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 shadow-sm hover:border-blue-500 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">
                          <Eye size={15} /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!paginatedOrderRows.length && (
                    <tr><td colSpan={7} className="px-5 py-16 text-center text-sm text-slate-500">No records match the selected filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="module-pagination">
              <div>
                Showing <span className="font-bold text-slate-900">{filteredRows.length ? (orderPage - 1) * orderPageSize + 1 : 0}</span> to <span className="font-bold text-slate-900">{Math.min(orderPage * orderPageSize, filteredRows.length)}</span> of <span className="font-bold text-slate-900">{filteredRows.length}</span> records
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span>Per page:</span>
                  <select
                    value={orderPageSize}
                    onChange={(e) => { setOrderPageSize(Number(e.target.value)); setOrderPage(1); }}
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded font-bold text-slate-900 "
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={orderPage <= 1}
                    onClick={() => setOrderPage(prev => Math.max(prev - 1, 1))}
                    className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
                  >
                    Prev
                  </button>
                  <span className="px-2 font-bold text-slate-800">Page {orderPage} of {totalOrderPages}</span>
                  <button
                    type="button"
                    disabled={orderPage >= totalOrderPages}
                    onClick={() => setOrderPage(prev => Math.min(prev + 1, totalOrderPages))}
                    className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      <OrderTypeSelectorModal
        isOpen={selectorOpen}
        onClose={() => setSelectorOpen(false)}
        onSelect={(type) => {
          setSelectorOpen(false);
          if (type === 'administrative-order') {
            resetOrderForm();
            setOrderFormOpen(true);
          } else {
            setActiveView('calendar');
            setEditingLeave(null);
            setLeaveFormOpen(true);
          }
        }}
      />

      {leaveFormOpen && (
        <ModalShell title={editingLeave ? 'Edit Leave Record' : 'Encode Leave Record'} eyebrow="Leave Calendar" onClose={() => { setLeaveFormOpen(false); setEditingLeave(null); }} maxWidth="max-w-2xl">
          <LeaveCalendarForm personnel={personnelList} initialRecord={editingLeave || undefined} onSubmit={handleLeaveSubmit} onCancel={() => { setLeaveFormOpen(false); setEditingLeave(null); }} />
        </ModalShell>
      )}

      {orderFormOpen && (
        <ModalShell title={editingOrder ? 'Edit Administrative Order' : 'New Administrative Order'} eyebrow="All Orders" onClose={() => { setOrderFormOpen(false); resetOrderForm(); }} maxWidth="max-w-5xl">
          <form onSubmit={submitOrderWizard} className="space-y-5 p-5 sm:p-6">
            {orderError && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{orderError}</div>}
            {editingOrderLocked && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">This order is <strong>{status}</strong> and is read-only. Status changes must use the workflow actions from the order details.</div>}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Step {orderWizardStep} of 4</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">{orderWizardStep === 1 ? 'Choose the order type' : orderWizardStep === 2 ? 'Add order details and dates' : orderWizardStep === 3 ? 'Complete the required details' : 'Select personnel and review'}</p>
                  <p className="mt-1 text-xs text-slate-600">{orderWizardStep === 1 ? 'Choose a series and purpose to set the order format.' : orderWizardStep === 2 ? 'Enter the subject, issue date, effective date, and any additional instructions.' : orderWizardStep === 3 ? 'Fields on this step depend on the purpose you selected.' : 'Choose the personnel involved, assign roles, and check the summary before generating.'}</p>
                </div>
                {!editingOrder && <span className="w-fit rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{backendConnected ? 'Official number on save' : 'Offline draft'}</span>}
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="Order form progress">
                {['Order type', 'Details', 'Purpose', 'Personnel'].map((label, index) => <div key={label} className="min-w-0"><div aria-hidden="true" className={`h-1.5 rounded-full ${index + 1 <= orderWizardStep ? 'bg-teal-600' : 'bg-slate-200'}`} /><p aria-current={index + 1 === orderWizardStep ? 'step' : undefined} className={`mt-1.5 truncate text-xs ${index + 1 === orderWizardStep ? 'font-bold text-teal-800' : 'text-slate-500'}`}>{index + 1}. {label}</p></div>)}
              </div>
            </div>
            <fieldset disabled={editingOrderLocked} className="grid gap-4 md:grid-cols-2 disabled:opacity-75">
              {orderWizardStep === 1 && <>
              <div className="md:col-span-2 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                <p className="font-semibold">Start by choosing what kind of order you are creating.</p>
                <p className="mt-1 text-xs text-blue-800">The purpose sets the required details and how personnel are described. {backendConnected ? 'The official number is assigned when you save and generate the order.' : 'This will be saved as an offline draft until the system reconnects.'}</p>
              </div>
              <label>
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Order number preview</span>
                <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 font-mono text-sm font-bold text-slate-800" aria-live="polite">
                  {editingOrder
                    ? orderNumber || (editingOrder.issuancePending ? 'Number pending — save after reconnecting to issue' : 'Legacy number unavailable')
                    : backendConnected ? generatedOrderNumberPreview : 'Number pending — reconnect to issue'}
                </div>
                <span className="mt-1 block text-xs text-slate-500">The next number is assigned on save. This preview does not reserve it.</span>
              </label>
              <div>
                <SearchableSelect label="Order series" required value={orderSeries} disabled={!!editingOrder} onChange={(value: string) => setOrderSeries(value as OrderSeries)} options={ORDER_SERIES_OPTIONS.map(option => ({ value: option.value, label: option.label, description: option.heading }))} />
                <p className="mt-1 text-xs text-slate-500">Choose General, Special, or Letter Order. This code appears in the order number.</p>
              </div>
              <div className="md:col-span-2">
                <SearchableSelect label="Order purpose" required value={purposeCode} disabled={!!editingOrder} onChange={updateOrderPurpose} options={ORDER_PURPOSE_OPTIONS.map(option => ({ ...option, description: ORDER_PURPOSE_HELP[option.value] }))} />
                {purposeDefinition && <p className="mt-1 text-xs text-slate-500">{ORDER_PURPOSE_HELP[purposeDefinition.value]}</p>}
              </div>
              </>}
              {orderWizardStep === 2 && <>
              {requiresFullMetadata ? <>
              <label className="md:col-span-2"><span className="mb-1.5 block text-sm font-medium text-slate-700">Order subject *</span><textarea required value={subject} onChange={(e) => setSubject(e.target.value)} rows={3} placeholder="Briefly describe the action in this order" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /><span className="mt-1 block text-xs text-slate-500">This is the subject line shown in the order document.</span></label>
              <label>
                <span className="mb-1 block text-sm font-medium text-slate-700">Date issued *</span>
                <span className="mb-1.5 block text-xs text-slate-500">The date printed in the order header.</span>
                <input required disabled={!!editingOrder} type="date" value={issuedDate} onChange={(e) => setIssuedDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500" />
              </label>
              <label>
                <span className="mb-1 block text-sm font-medium text-slate-700">Effective date *</span>
                <span className="mb-1.5 block text-xs text-slate-500">When the action in this order takes effect.</span>
                <input required type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              </label>
              </> : <div className="md:col-span-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900"><p className="font-semibold">Minimal upload registration</p><p className="mt-1 text-xs text-emerald-700">Subject and dates will be derived automatically from the DOCX filename and the current date. Add optional context in the Description field below.</p></div>}
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Additional instructions or context <span className="font-normal text-slate-500">(optional)</span></span>
                <span className="mb-1.5 block text-xs text-slate-500">Include any extra directive that should appear in the generated order.</span>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Add instructions or context" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              </label>
              </>}
              {orderWizardStep === 3 && <>
              <div className="md:col-span-2 rounded-xl border border-teal-100 bg-teal-50 p-4">
                <p className="text-sm font-semibold text-teal-950">{purposeDefinition?.label || 'Purpose details'}</p>
                <p className="mt-1 text-xs text-teal-800">{purposeDefinition ? ORDER_PURPOSE_HELP[purposeDefinition.value] : 'Enter the details needed for this order.'} Required fields are marked with an asterisk.</p>
              </div>
              {(purposeDefinition?.fields || []).map(renderPurposeField)}
              </>}
              {orderWizardStep === 4 && <>
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">Order summary</p>
                <div className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <p><span className="text-slate-500">Type:</span> <span className="font-medium text-slate-800">{orderSeries} · {purposeDefinition?.label || purposeCode}</span></p>
                  <p><span className="text-slate-500">Status:</span> <span className="font-medium text-slate-800">{status}</span></p>
                  <p className="break-words"><span className="text-slate-500">Subject:</span> <span className="font-medium text-slate-800">{subject || 'Not entered'}</span></p>
                  <p><span className="text-slate-500">Dates:</span> <span className="font-medium text-slate-800">Issued {formatDate(issuedDate)} · Effective {formatDate(effectiveDate)}</span></p>
                  <p className="break-words"><span className="text-slate-500">Certifying official:</span> <span className="font-medium text-slate-800">{signatory} — {signatoryTitle}</span></p>
                  <p className="break-words"><span className="text-slate-500">Signatory:</span> <span className="font-medium text-slate-800">{certifyingOfficial}, {certifyingOfficialRank} — {certifyingOfficialPosition}</span></p>
                  {(purposeDefinition?.fields || []).filter(field => String(purposeData[field.key] || '').trim()).map(field => <p key={field.key} className="break-words"><span className="text-slate-500">{field.label}:</span> <span className="font-medium text-slate-800">{purposeData[field.key]}</span></p>)}
                </div>
              </div>
              <div className="md:col-span-2">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-medium text-slate-700">Personnel included in this order</span>
                    <p className="mt-0.5 text-xs text-slate-500">Select the personnel records involved, then assign each person’s role in the order.</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800">{selectedPersonnelIds.length} selected</span>
                </div>
                <div className="mb-2 flex flex-col gap-2 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input aria-label="Search personnel" value={personnelSearch} onChange={event => setPersonnelSearch(event.target.value)} placeholder="Search name, rank, badge number, or unit" className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
                  </div>
                  <select aria-label="Filter personnel by unit" value={personnelUnitFilter} onChange={event => setPersonnelUnitFilter(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 focus:border-teal-600 focus:ring-2 focus:ring-teal-100 sm:w-56">
                    <option value="">All units, divisions, and sub-units</option>
                    {unitOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <button type="button" disabled={!filteredPersonnel.length} onClick={toggleAllFilteredPersonnel} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                    {filteredPersonnel.length > 0 && filteredPersonnel.every(person => selectedPersonnelIds.includes(person.id)) ? 'Clear shown' : 'Select shown'}
                  </button>
                  <button type="button" onClick={() => { setSelectedPersonnelIds([]); setPersonnelRoleAssignments({}); }} disabled={!selectedPersonnelIds.length} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Clear selection</button>
                </div>
                <div className="mb-2 flex items-center justify-between gap-3 text-xs text-slate-500">
                  <label className={`inline-flex items-center gap-2 ${selectedPersonnelIds.length ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}><input type="checkbox" disabled={!selectedPersonnelIds.length} checked={showSelectedPersonnelOnly} onChange={event => setShowSelectedPersonnelOnly(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600" />Show selected only</label>
                  <span>Showing {filteredPersonnel.length} of {personnelList.length} personnel</span>
                </div>
                {selectedPersonnel.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5 rounded-xl border border-blue-100 bg-blue-50 p-2">
                    {selectedPersonnel.map(person => person && <span key={person.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 ring-1 ring-blue-200">{person.rank} {person.lastName}<button type="button" onClick={() => toggleOrderPersonnel(person.id)} aria-label={`Remove ${person.fullName}`} className="font-bold text-blue-500 hover:text-blue-800">×</button></span>)}
                  </div>
                )}
                {selectedPersonnel.length > 0 && (
                  <div className="mb-2 space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Role in this order</p>
                      <p className="mt-1 text-xs text-slate-500">Choose how each selected person is involved. Roles marked with * are required.</p>
                    </div>
                    {selectedPersonnel.map(person => {
                      if (!person) return null;
                      const roleOptions = purposeDefinition?.personnelRoles || [{ code: 'affected' as const, label: 'Selected personnel', multiple: true, required: true }];
                      return (
                        <div key={`role-${person.id}`} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <span className="min-w-0 truncate text-xs font-semibold text-slate-800">{person.rank} {person.fullName}</span>
                          <select value={personnelRoleAssignments[person.id] || defaultPersonnelRole} onChange={event => setPersonnelRoleAssignments(previous => ({ ...previous, [person.id]: event.target.value as OrderPersonnelRoleCode }))} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-teal-600 focus:ring-2 focus:ring-teal-100 sm:w-64">
                            {roleOptions.map(role => <option key={role.code} value={role.code}>{role.label}{role.required ? ' *' : ''}</option>)}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-300 bg-slate-50 p-2">
                  {filteredPersonnel.map((person) => (
                    <label key={person.id} className="flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white">
                      <input
                        type="checkbox"
                        checked={selectedPersonnelIds.includes(person.id)}
                        onChange={() => toggleOrderPersonnel(person.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{person.rank} {person.fullName}</span>
                        <span className="block truncate text-xs text-slate-500">{person.badgeNo || 'No badge'} · {person.sub_unit || person.division || person.unitCategory || 'Unit not recorded'}</span>
                      </span>
                    </label>
                  ))}
                  {!filteredPersonnel.length && <p className="px-3 py-6 text-center text-sm text-slate-500">No personnel match these filters.</p>}
                </div>
              </div>
              <div className="md:col-span-2 border-t border-slate-200 pt-4">
                <p className="text-sm font-semibold text-slate-800">Signatory</p>
                <p className="mt-1 text-xs text-slate-500">This block appears below the certifying official in the generated order. Update it when the person holding this position changes.</p>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Name *</span><input required value={certifyingOfficial} onChange={event => setCertifyingOfficial(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Rank *</span><input required value={certifyingOfficialRank} onChange={event => setCertifyingOfficialRank(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                  <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Position or office *</span><input required value={certifyingOfficialPosition} onChange={event => setCertifyingOfficialPosition(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
                </div>
              </div>
              <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Certifying official name and rank {requiresFullMetadata && '*'}</span><input required={requiresFullMetadata} value={signatory} onChange={(e) => setSignatory(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /><span className="mt-1 block text-xs text-slate-500">This block appears in the upper-right of the generated order.</span></label>
              <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Certifying official title or position {requiresFullMetadata && '*'}</span><input required={requiresFullMetadata} value={signatoryTitle} onChange={(e) => setSignatoryTitle(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100" /></label>
              {editingOrder?.fileName && <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                This record contains a legacy DOCX attachment. It remains available from the order details view; new changes use the generated order document workflow.
              </div>}
              </>}
            </fieldset>
            <div className="sticky bottom-0 z-10 flex flex-col-reverse gap-2 border-t border-slate-200 bg-white pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {orderWizardStep > 1 && <button type="button" onClick={() => { setOrderError(''); setOrderWizardStep(previous => previous - 1); }} disabled={savingOrder} className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto">Back</button>}
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" onClick={() => { setOrderFormOpen(false); resetOrderForm(); }} disabled={savingOrder} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
              {!editingOrderLocked && <button type="submit" disabled={savingOrder} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60">{savingOrder ? (backendConnected ? 'Saving and generating...' : 'Saving draft...') : orderWizardStep < 4 ? orderWizardStep === 1 ? 'Continue to details' : orderWizardStep === 2 ? 'Continue to purpose details' : 'Continue to personnel' : backendConnected ? editingOrder?.issuancePending ? 'Issue and generate' : editingOrder ? 'Update and regenerate' : 'Save and generate' : 'Save draft locally'}</button>}
              </div>
            </div>
          </form>
        </ModalShell>
      )}

      {selectedOrder && (
        <ModalShell title={getOrderNumberDisplay(selectedOrder, 'Administrative Order')} eyebrow="Administrative Order" onClose={() => setSelectedOrder(null)}>
          <div className="grid gap-4 p-6 sm:grid-cols-2">
            <Detail label="Order number" value={getOrderNumberDisplay(selectedOrder)} />
            <Detail label="Order classification" value={selectedOrder.purposeCode ? `${selectedOrder.series || 'SO'} — ${formatOrderPurposeLabel(selectedOrder.purposeCode, selectedOrder.purposeLabel)}` : selectedOrder.orderType || selectedOrder.type || 'Administrative Order'} />
            <Detail label="Status" value={selectedOrderStatus || 'Draft'} />
            <Detail label="Designation Date / Issued Date (Upper-Right Header)" value={formatDate(selectedOrder.issuedDate)} />
            <Detail label="Effective Date of Designation (Order Body)" value={formatDate(selectedOrder.effectiveDate)} />
            <div className="sm:col-span-2"><Detail label="Subject" value={selectedOrder.subject} /></div>
            <Detail label="Selected personnel" value={selectedOrder.personnelIds?.length ? selectedOrder.personnelIds.map(id => personnelNames.get(id) || 'Unknown personnel').join('\n') : String(selectedOrder.affectedPersonnelCount || 1)} />
            <Detail label="Certifying official" value={[selectedOrder.signatory, selectedOrder.signatoryTitle].filter(Boolean).join(' - ')} />
            <Detail label="Signatory" value={[selectedOrder.certifyingOfficial, selectedOrder.certifyingOfficialRank, selectedOrder.certifyingOfficialPosition].filter(Boolean).join('\n')} />
            {selectedOrder.issuancePending && <div className="sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This draft is saved on this device. Its official order number will be assigned when you reconnect and save it to the central register.</div>}
            {selectedOrder.description && <div className="sm:col-span-2"><Detail label="Description" value={selectedOrder.description} /></div>}
            {getOrderPurposeDefinition(selectedOrder.purposeCode)?.fields.map(field => {
              const rawValue = selectedOrder.purposeData?.[field.key];
              const value = Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue ?? '').trim();
              return value ? <div key={field.key} className="sm:col-span-2"><Detail label={field.label} value={value} /></div> : null;
            })}
            <div className="sm:col-span-2 rounded-xl border border-cyan-200 bg-cyan-50/60 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-cyan-950">Assignment postings</p>
                  <p className="mt-1 text-xs text-cyan-900">Posting orders apply when released and take effect on the order’s effective date.</p>
                  <p className="mt-2 text-xs font-semibold text-slate-700">Effect status: {selectedOrder.assignmentEffectStatus || (selectedOrderStatus === 'Released' ? 'Pending' : 'Not released')}</p>
                  {selectedOrder.assignmentEffectMessage && <p className="mt-1 text-xs text-slate-600">{selectedOrder.assignmentEffectMessage}</p>}
                </div>
                {canEdit && backendConnected && selectedOrderStatus === 'Released' && !['Applied', 'Not applicable'].includes(selectedOrder.assignmentEffectStatus || '') && (
                  <button type="button" onClick={() => void transitionSelectedOrder('Released')} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-cyan-300 bg-white px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-100">
                    <RefreshCw size={14} /> Apply or retry effects
                  </button>
                )}
                {canEdit && backendConnected && selectedOrderStatus === 'Revoked' && !['Reversed', 'Not applicable'].includes(selectedOrder.assignmentEffectStatus || '') && (
                  <button type="button" onClick={() => void transitionSelectedOrder('Revoked')} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50">
                    <RefreshCw size={14} /> Retry reversal
                  </button>
                )}
              </div>
              {(() => {
                const linkedAssignments = assignmentsList.filter(assignment =>
                  assignment.orderId === selectedOrder.id ||
                  assignment.endedByOrderId === selectedOrder.id ||
                  assignment.terminationOrderId === selectedOrder.id ||
                  assignment.revokedByOrderId === selectedOrder.id ||
                  assignment.relatedOrderIds?.includes(selectedOrder.id)
                );
                return linkedAssignments.length ? (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-cyan-100 bg-white">
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500"><tr><th className="px-3 py-2 font-semibold">Personnel</th><th className="px-3 py-2 font-semibold">Posting</th><th className="px-3 py-2 font-semibold">Effective</th><th className="px-3 py-2 font-semibold">Status</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {linkedAssignments.map(assignment => {
                          const person = personnelList.find(item => item.id === assignment.personnelId);
                          return <tr key={assignment.id}><td className="px-3 py-2 font-semibold text-slate-800">{person?.fullName || assignment.personnelId}</td><td className="px-3 py-2 text-slate-700">{assignment.position}{assignment.unit ? ` · ${assignment.unit}` : ''}</td><td className="px-3 py-2 text-slate-600">{formatDate(assignment.effectiveDate || assignment.startDate)}</td><td className="px-3 py-2 font-semibold text-slate-700">{assignment.status}{assignment.revokedByOrderId === selectedOrder.id ? ' · order revoked' : ''}</td></tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="mt-3 text-xs text-slate-500">No assignment records are linked to this order yet.</p>;
              })()}
            </div>
            <div className="sm:col-span-2 grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-teal-950"><FileText size={16} /> Generated unsigned order</p>
                <p className="mt-1 text-xs text-teal-800">System-generated DOCX prepared for printing and wet signature.</p>
                <p className="mt-1 text-xs text-teal-800">Document Editor changes are saved as a separate local draft.</p>
                {hasGeneratedOrderDocument(selectedOrder) ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {!hasCurrentOrderTemplate(selectedOrder) && <p className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      {canEdit && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '')
                        ? selectedOrder.purposeCode === 'TDS'
                          ? 'Regenerate this saved document to apply the Termination of Designation template in View and Download.'
                          : 'This saved document uses an earlier letterhead. Regenerate it to apply the 1-inch ITMS seal in View and Download.'
                        : 'This saved document uses an earlier template and is preserved as issued.'}
                    </p>}
                    <button
                      type="button"
                      onClick={() => void viewGeneratedOrderDocument(selectedOrder)}
                      disabled={loadingDocumentPreview}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-60"
                    >
                      <Eye size={15} /> {loadingDocumentPreview ? 'Loading...' : 'View'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadGeneratedOrderDocument(selectedOrder).catch(error => setToast({ type: 'error', message: error instanceof Error ? error.message : 'Unable to download the generated order.' }))}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                    >
                      <Download size={15} /> Download
                    </button>
                    {canEdit && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && (
                      <button
                        type="button"
                        onClick={() => void regenerateSelectedOrderDocument(selectedOrder, !hasCurrentOrderTemplate(selectedOrder))}
                        disabled={regeneratingDocument}
                        className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-60"
                      >
                        <RefreshCw size={15} className={regeneratingDocument ? 'animate-spin' : ''} /> {regeneratingDocument ? 'Regenerating...' : hasCurrentOrderTemplate(selectedOrder) ? 'Regenerate document' : selectedOrder.purposeCode === 'TDS' ? 'Regenerate and view TDS template' : 'Regenerate and view with 1-inch ITMS seal'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleEditOrderInDocumentEditor(selectedOrder)}
                      disabled={loadingOrderEditor}
                      className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60"
                    >
                      <FilePenLine size={15} /> {loadingOrderEditor ? 'Opening...' : 'Edit local draft'}
                    </button>
                    {hasLocalOrderDraft(selectedOrder) && <button type="button" onClick={() => void viewOrderDraft(selectedOrder)} className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"><Eye size={15} /> Preview local draft</button>}
                  </div>
                ) : (
                  <div className="mt-3 rounded-lg border border-dashed border-teal-300 bg-white p-3 text-xs text-teal-800">
                    <p>No generated document is available.</p>
                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => void handleEditOrderInDocumentEditor(selectedOrder)}
                        disabled={loadingOrderEditor}
                        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-teal-300 bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                      >
                        <FilePenLine size={15} /> {loadingOrderEditor ? 'Opening...' : 'Edit local draft'}
                      </button>
                      {hasLocalOrderDraft(selectedOrder) && <button type="button" onClick={() => void viewOrderDraft(selectedOrder)} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"><Eye size={15} /> Preview local draft</button>}
                      {canEdit && backendConnected && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && (
                        <button
                          type="button"
                          onClick={() => void regenerateSelectedOrderDocument(selectedOrder)}
                          disabled={regeneratingDocument}
                          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-60"
                        >
                          <RefreshCw size={15} className={regeneratingDocument ? 'animate-spin' : ''} /> {regeneratingDocument ? 'Generating...' : 'Generate document'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-blue-950"><Upload size={16} /> Approved order copy</p>
                <p className="mt-1 text-xs text-blue-800">Scanned copy of the approved order. JPEG, PNG, or WEBP.</p>
                {selectedOrder.signedDocument ? <>
                  <p className="mt-3 truncate text-xs font-semibold text-slate-800" title={selectedOrder.signedDocument.fileName}>{selectedOrder.signedDocument.fileName} · v{selectedOrder.signedDocument.version}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => openSignedOrderDocument(selectedOrder)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Eye size={15} /> View</button>
                    <button type="button" onClick={() => openSignedOrderDocument(selectedOrder, true)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Download size={15} /> Download</button>
                    {canEdit && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && <label className={`col-span-2 inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 ${uploadingSignedDocument ? 'pointer-events-none opacity-60' : ''}`}><Upload size={15} /> {uploadingSignedDocument ? 'Replacing...' : 'Replace approved copy'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploadingSignedDocument} onChange={event => { void replaceSignedOrderDocument(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label>}
                    {canEdit && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && <button type="button" onClick={() => void removeSignedOrderDocument(selectedOrder)} className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"><Trash2 size={15} /> Remove approved copy</button>}
                  </div>
                </> : <div className="mt-3 rounded-lg border border-dashed border-blue-300 bg-white p-3"><p className="text-xs text-blue-800">No approved order copy uploaded. Upload one before marking this order Signed.</p>{canEdit && !LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && <label className={`mt-3 inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-blue-300 bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 ${uploadingSignedDocument ? 'pointer-events-none opacity-60' : ''}`}><Upload size={15} /> {uploadingSignedDocument ? 'Uploading...' : 'Upload approved copy'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploadingSignedDocument} onChange={event => { void replaceSignedOrderDocument(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label>}</div>}
              </div>
            </div>
            {selectedOrder.fileName && <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><FileText size={16} className="text-slate-500" /> Source document</p>
                  <p className="mt-1 text-xs text-slate-500">View, download, or replace the attached Word file.</p>
                </div>
                {selectedOrder.fileName && <span className="w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">DOCX attached</span>}
              </div>
              {selectedOrder.fileName ? (
                <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-center">
                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
                    <p className="truncate text-sm font-semibold text-slate-800" title={selectedOrder.fileName}>{selectedOrder.fileName}</p>
                    <p className="mt-1 text-xs text-slate-500">Version {selectedOrder.documentVersion || 1} · {selectedOrder.fileSize ? `${(selectedOrder.fileSize / 1024 / 1024).toFixed(2)} MB` : 'Size unavailable'}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                    <button type="button" onClick={() => void openStoredDocument(selectedOrder)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"><Eye size={15} /> Open source</button>
                    <button type="button" onClick={() => void openStoredDocument(selectedOrder, true)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"><Download size={15} /> Download</button>
                    <span className="col-span-2 text-[11px] text-slate-500">Legacy DOCX is read-only. Use the generated order and approved copy sections for current document actions.</span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500">No DOCX document uploaded yet.</p>
                  <p className="text-xs text-slate-500">No generated order is recorded for this legacy document.</p>
                </div>
              )}
            </div>}
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Workflow history</p>
                  <p className="text-xs text-slate-500">Every controlled status change is recorded with its actor and time.</p>
                </div>
                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{orderHistory.length} event{orderHistory.length === 1 ? '' : 's'}</span>
              </div>
              {orderHistory.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500"><tr><th className="px-2 py-2 font-semibold">Change</th><th className="px-2 py-2 font-semibold">Changed by</th><th className="px-2 py-2 font-semibold">Date</th><th className="px-2 py-2 font-semibold">Reason</th></tr></thead>
                    <tbody className="divide-y divide-slate-200">
                      {orderHistory.map(event => <tr key={event.id}><td className="px-2 py-2 font-semibold text-slate-800">{event.fromStatus || 'Created'} → {event.toStatus}</td><td className="px-2 py-2 text-slate-600">{event.changedBy || 'System'}</td><td className="px-2 py-2 text-slate-600">{event.changedAt ? new Date(event.changedAt).toLocaleString('en-PH') : '—'}</td><td className="px-2 py-2 text-slate-600">{event.reason || '—'}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-xs text-slate-500">No status changes recorded yet.</p>}
            </div>
            {canEdit && (
              <div className="sm:col-span-2 flex justify-end gap-2 border-t border-slate-200 pt-4">
                {!selectedOrder.issuancePending && selectedOrderStatus === 'Draft' && <button type="button" onClick={() => transitionSelectedOrder('For Approval')} className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700">Submit for approval</button>}
                {selectedOrderStatus === 'For Approval' && <button type="button" onClick={() => transitionSelectedOrder('Signed')} disabled={!selectedOrder.signedDocument} title={selectedOrder.signedDocument ? 'Mark this order as signed' : 'Upload the approved order copy first'} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Mark signed</button>}
                {selectedOrderStatus === 'Signed' && <button type="button" onClick={() => transitionSelectedOrder('Released')} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">Release order</button>}
                {selectedOrderStatus === 'Released' && <button type="button" onClick={() => transitionSelectedOrder('Archived')} className="inline-flex items-center gap-2 rounded-xl bg-slate-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">Archive order</button>}
                {['For Approval', 'Signed', 'Released'].includes(selectedOrderStatus || '') && <button type="button" onClick={() => transitionSelectedOrder('Revoked')} className="inline-flex items-center gap-2 rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50">Revoke</button>}
                {selectedOrderStatus === 'Revoked' && <button type="button" onClick={openRestoreOrder} className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100"><RotateCcw size={16} /> Restore order</button>}
                {['Draft', 'Revoked'].includes(selectedOrderStatus || '') && <button type="button" onClick={() => removeRecord('order', selectedOrder.id, 'administrative order')} className="inline-flex items-center gap-2 rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"><Trash2 size={16} /> Delete</button>}
                {!LOCKED_ORDER_STATUSES.has(selectedOrderStatus || '') && <button type="button" onClick={() => openOrderEdit(selectedOrder)} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"><Edit3 size={16} /> {selectedOrder.issuancePending && backendConnected ? 'Issue pending order' : 'Edit order'}</button>}
              </div>
            )}
          </div>
        </ModalShell>
      )}

      <Modal
        isOpen={revokeDialogOpen}
        onClose={() => { if (!submittingRevoke) { setRevokeDialogOpen(false); setRevokeReason(''); } }}
        title="Revoke administrative order"
        subtitle="This action changes the order status and records the reason in workflow history."
        maxWidth="md"
        closeOnBackdrop={!submittingRevoke}
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => { setRevokeDialogOpen(false); setRevokeReason(''); }} disabled={submittingRevoke} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">Cancel</button>
            <button type="button" onClick={() => void confirmRevokeOrder()} disabled={submittingRevoke} className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-60">{submittingRevoke && <Loader2 size={16} className="animate-spin" />} {submittingRevoke ? 'Revoking...' : 'Revoke order'}</button>
          </div>
        )}
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            <p className="font-semibold">Revoke {selectedOrder ? getOrderNumberDisplay(selectedOrder, 'this order') : 'this order'}?</p>
            <p className="mt-1 text-xs leading-5 text-rose-800">The order will become read-only. You may provide a reason for the audit trail.</p>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reason <span className="font-normal text-slate-400">(optional)</span></span>
            <textarea value={revokeReason} onChange={event => setRevokeReason(event.target.value)} rows={4} maxLength={500} autoFocus placeholder="Explain why this order is being revoked..." className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-rose-500 focus:ring-2 focus:ring-rose-100" />
            <span className="mt-1 block text-right text-[11px] text-slate-400">{revokeReason.length}/500</span>
          </label>
        </div>
      </Modal>

      <Modal
        isOpen={restoreDialogOpen}
        onClose={() => { if (!submittingRestore) { setRestoreDialogOpen(false); setRestoreReason(''); } }}
        title="Restore revoked order"
        subtitle="Return the order to its previous workflow status and record the correction."
        maxWidth="md"
        closeOnBackdrop={!submittingRestore}
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => { setRestoreDialogOpen(false); setRestoreReason(''); }} disabled={submittingRestore} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">Cancel</button>
            <button type="button" onClick={() => void confirmRestoreOrder()} disabled={submittingRestore} className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60">{submittingRestore && <Loader2 size={16} className="animate-spin" />} {submittingRestore ? 'Restoring...' : 'Restore order'}</button>
          </div>
        )}
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-semibold">Restore {selectedOrder ? getOrderNumberDisplay(selectedOrder, 'this order') : 'this order'}?</p>
            <p className="mt-1 text-xs leading-5 text-amber-900">It will return to <span className="font-semibold">{revokedReturnStatus}</span>. You may provide a reason for the audit trail.</p>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reason <span className="font-normal text-slate-400">(optional)</span></span>
            <textarea value={restoreReason} onChange={event => setRestoreReason(event.target.value)} rows={4} maxLength={500} autoFocus placeholder="Explain why this order is being restored..." className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            <span className="mt-1 block text-right text-[11px] text-slate-400">{restoreReason.length}/500</span>
          </label>
        </div>
      </Modal>

      <Modal
        isOpen={!!deleteTarget}
        onClose={() => { if (!submittingDelete) setDeleteTarget(null); }}
        title="Delete record"
        subtitle="This action permanently removes the selected record from the register."
        maxWidth="md"
        closeOnBackdrop={!submittingDelete}
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setDeleteTarget(null)} disabled={submittingDelete} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">Cancel</button>
            <button type="button" onClick={() => void confirmDeleteRecord()} disabled={submittingDelete} className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-60">{submittingDelete && <Loader2 size={16} className="animate-spin" />} {submittingDelete ? 'Deleting...' : 'Delete permanently'}</button>
          </div>
        )}
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
            <p className="font-semibold">Delete this {deleteTarget?.label || 'record'}?</p>
            <p className="mt-1 text-xs leading-5 text-rose-900">This cannot be undone. For administrative orders, only Draft and Revoked records can be deleted; signed, released, and archived orders remain protected.</p>
          </div>
        </div>
      </Modal>

      {documentPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col p-2 sm:p-4">
          <div className="flex-1 bg-white dark:bg-[#070d18] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <DocumentPageSheet
              htmlContent={documentPreview.html}
              title={getOrderNumberDisplay(documentPreview.order, 'Administrative Order')}
              onClose={() => setDocumentPreview(null)}
              onEdit={canEdit && !LOCKED_ORDER_STATUSES.has(normalizedOrderStatus(documentPreview.order)) ? () => {
                const ord = documentPreview.order;
                setDocumentPreview(null);
                void handleEditOrderInDocumentEditor(ord);
              } : undefined}
            />
          </div>
        </div>
      )}

      {generatedPreview && <GeneratedOrderPreview
        title={getOrderNumberDisplay(generatedPreview.order, 'Administrative Order')}
        version={generatedPreview.version}
        pdfUrl={generatedPreview.pdfUrl}
        docxBlob={generatedPreview.docxBlob}
        onClose={() => setGeneratedPreview(null)}
        onEdit={canEdit && !LOCKED_ORDER_STATUSES.has(normalizedOrderStatus(generatedPreview.order)) ? () => {
          const order = generatedPreview.order;
          setGeneratedPreview(null);
          void handleEditOrderInDocumentEditor(order);
        } : undefined}
        onDownloadDocx={() => downloadGeneratedOrderDocument(generatedPreview.order, generatedPreview.version, generatedPreview.docxBlob)}
        onDownloadPdf={generatedPreview.pdfUrl ? () => downloadGeneratedOrderPdf(generatedPreview.order, generatedPreview.version) : undefined}
      />}

      {selectedLeave && (
        <ModalShell title="Leave Information" eyebrow="Leave Calendar" onClose={() => setSelectedLeave(null)} maxWidth="max-w-xl">
          <div className="space-y-5 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Detail label="Name of personnel" value={personnelNames.get(selectedLeave.personnelId) || 'Unknown personnel'} /></div>
              <Detail label="Type of leave" value={selectedLeave.leaveType} />
              <Detail label="Status" value={selectedLeave.status} />
              <Detail label="Start date" value={formatDate(selectedLeave.startDate)} />
              <Detail label="End date" value={formatDate(selectedLeave.endDate || selectedLeave.startDate)} />
              <Detail label="Duration" value={`${selectedLeave.days} day${selectedLeave.days === 1 ? '' : 's'}`} />
              {selectedLeave.purpose && <div className="sm:col-span-2"><Detail label="Notes" value={selectedLeave.purpose} /></div>}
            </div>
            {canEdit && (
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => removeRecord('leave', selectedLeave.id, 'leave record')} className="inline-flex items-center gap-2 rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"><Trash2 size={16} /> Delete</button>
                <button type="button" onClick={() => openLeaveEdit(selectedLeave)} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">Edit through leave form</button>
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {orderEditingInDocumentEditor && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col p-2 sm:p-4">
          <div className="flex-1 bg-white dark:bg-[#070d18] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <DocumentErrorBoundary onClose={() => setOrderEditingInDocumentEditor(null)}>
              <DocumentEditorModule
                initialDocument={orderEditingInDocumentEditor.document}
                associatedOrder={orderEditingInDocumentEditor.order}
                personnelList={personnelList}
                onSave={handleSaveOrderFromDocumentEditor}
                onClose={() => {
                  setOrderEditingInDocumentEditor(null);
                  if (selectedOrder) {
                    viewOrderDraft(selectedOrder);
                  }
                }}
              />
            </DocumentErrorBoundary>
          </div>
        </div>
      )}

      {isLeaveExportOpen && (
        <ExportPrintModal
          isOpen={isLeaveExportOpen}
          onClose={() => setIsLeaveExportOpen(false)}
          reportTitle={leaveExportTitle}
          data={leaveExportRows}
          columns={LEAVE_EXPORT_COLUMNS}
          reportType="leave"
          controls={leaveExportControls}
        />
      )}

      {toast && <NotificationToast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
    </div>
  );
};

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-slate-50 p-4">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-slate-900">{value || '—'}</p>
  </div>
);
