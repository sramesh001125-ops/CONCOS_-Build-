// One icon set (Lucide) for the whole app, chosen by screen or group id.
import { Home, Bot, Network, FileSearch, FolderKanban, ClipboardList, HardHat, CalendarCheck, NotebookPen, Search, Megaphone, UserSearch, Handshake, Mail, UserPlus, ShoppingCart, Package, Wallet, ReceiptText, ChartColumn, DatabaseBackup, Users, ScrollText, ContactRound, Calculator, GanttChartSquare, DraftingCompass, CircleHelp, FileSignature, FileText, Truck, Tractor, ShieldCheck, TriangleAlert, Replace, CalendarClock, KeyRound, BadgeCheck, Workflow, LayoutGrid, BookOpen, Sparkles, Bell, MapPin, type LucideIcon, Wrench, Leaf, Lock, ListChecks } from 'lucide-react';

const MAP: Record<string, LucideIcon> = {
  '': Home, home: Home, command: Bot, agentmap: Network, docs: FileSearch, labourai: Bot,
  projects: FolderKanban, boq: ClipboardList, lead: ContactRound, tender: Calculator, schedule: GanttChartSquare, drawings: DraftingCompass, rfis: CircleHelp,
  workers: HardHat, attendance: CalendarCheck, dpr: NotebookPen, equipment: Tractor, quality: BadgeCheck, safety: TriangleAlert,
  rozgar: Search, post: Megaphone, search: UserSearch, bookings: Handshake, messages: Mail, assist: UserPlus,
  procure: ShoppingCart, stores: Package, subcontracts: FileSignature, quotes: FileText, orders: Truck,
  wages: Wallet, payments: ReceiptText, addas: MapPin, procureplan: ShieldCheck, measure: Calculator, warranty: ShieldCheck, service: Wrench, environment: Leaf, security: Lock, limits: ListChecks, supplierdesk: Truck, suppliers: Truck, portal: Handshake, access: KeyRound, mypay: Wallet, finance: ReceiptText, accounts: Calculator, recruit: UserSearch, mastri: HardHat, myprofile: ContactRound, earnings: Wallet, changes: Replace, cashplan: CalendarClock,
  reports: ChartColumn, handover: KeyRound, compliance: ShieldCheck, backup: DatabaseBackup, team: Users, audit: ScrollText,
  workflow: Workflow, modules: LayoutGrid, help: BookOpen, whatsnew: Sparkles, approvals: Bell,
  'g:ai': Bot, 'g:plan': DraftingCompass, 'g:site': HardHat, 'g:labour': Handshake, 'g:buy': ShoppingCart, 'g:money': Wallet, 'g:handover': KeyRound, 'g:admin': ShieldCheck,
};

export function Icon({ id, size = 20, className }: { id: string; size?: number; className?: string }) {
  const C = MAP[id] ?? LayoutGrid;
  return <C size={size} className={className} aria-hidden="true" strokeWidth={1.8} />;
}
