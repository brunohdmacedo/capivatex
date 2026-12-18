import {
  BookOpen,
  ClipboardCheck,
  FileText,
  FlaskConical,
  GraduationCap,
  LayoutPanelTop,
  Mail,
  Newspaper,
  Presentation,
  Sigma,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { TemplateId } from 'capivatex-templates';

export const TEMPLATE_ICONS: Record<TemplateId, LucideIcon> = {
  article: FileText,
  abnt: GraduationCap,
  ieee: Newspaper,
  ams: Sigma,
  acs: FlaskConical,
  elsevier: Newspaper,
  acm: Newspaper,
  thesis: BookOpen,
  report: FileText,
  beamer: Presentation,
  poster: LayoutPanelTop,
  cv: UserRound,
  letter: Mail,
  exam: ClipboardCheck,
};
