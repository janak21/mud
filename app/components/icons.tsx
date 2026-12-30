import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AiMagicIcon, Briefcase01Icon, Copy01Icon, Linkedin01Icon, Mail01Icon, UserCircleIcon, Alert02Icon, AlertCircleIcon, ArrowDown01Icon, ArrowDownToLineIcon, ArrowRight01Icon, ArrowUp01Icon, Analytics01Icon, Building06Icon, Folder01Icon, DatabaseIcon, Home01Icon, UserMultipleIcon, Cancel01Icon, CancelCircleIcon, ComputerIcon, Moon02Icon, Sun03Icon,
  CheckmarkCircle02Icon, Coins01Icon, ContactBookIcon, Plug01Icon, InformationCircleIcon, LayoutTwoColumnIcon, LinkSquare02Icon,
  Loading03Icon, Logout03Icon, MoreHorizontalIcon, PencilEdit02Icon, PlayIcon, PlusSignIcon, Search01Icon, Sent02Icon, SidebarLeft01Icon, Stethoscope02Icon, StopIcon as StopGlyph, Tick02Icon,
  UserShield01Icon, ViewIcon, ViewOffSlashIcon, WorkHistoryIcon, SortingAZ01Icon, SortingZA01Icon,
  AiBrain01Icon, CalendarAdd01Icon, CheckmarkBadge01Icon, Clock01Icon, DashedLineCircleIcon, IdentityCardIcon, Link01Icon, Location01Icon, MailEdit01Icon, MailValidation01Icon,
  Route01Icon, StarIcon, Table01Icon, Target02Icon, TaskDone01Icon, TextIcon, Timer01Icon, Book02Icon,
  BotIcon, BulbIcon, Chess01Icon, JusticeScaleIcon, MailBlock01Icon, Message01Icon, Mic01Icon, PuzzleIcon, Tag01Icon,
} from "@hugeicons/core-free-icons";

// The app's icons: Hugeicons (free set, MIT), stroke 1.5, 16px unless a class sizes them. Picked for what each view
// does, not the first generic glyph: the pain library is a stethoscope because the engine diagnoses, Team is a
// shield because that page is about who has access, the CRM is a database because it holds everyone, an engine suggestion is the AI wand.
type Props = { className?: string; strokeWidth?: number; "aria-hidden"?: boolean };
const make = (icon: IconSvgElement) => function Icon({ className, strokeWidth = 1.5 }: Props) {
  return <HugeiconsIcon icon={icon} size="1rem" strokeWidth={strokeWidth} className={className} aria-hidden />;
};

export const CompaniesIcon = make(Building06Icon);
export const ContactsIcon = make(ContactBookIcon);
export const PainsIcon = make(Stethoscope02Icon);
export const KnowledgeIcon = make(Book02Icon);
export const CostIcon = make(Coins01Icon);
export const TeamIcon = make(UserShield01Icon);
export const HomeIcon = make(Home01Icon);
export const CrmIcon = make(DatabaseIcon);
export const PeopleIcon = make(UserMultipleIcon);
export const AnalyticsIcon = make(Analytics01Icon);
export const CampaignsIcon = make(Folder01Icon);
export const SidebarIcon = make(SidebarLeft01Icon);
export const SignOutIcon = make(Logout03Icon);
export const SystemThemeIcon = make(ComputerIcon);
export const LightThemeIcon = make(Sun03Icon);
export const DarkThemeIcon = make(Moon02Icon);
export const SearchIcon = make(Search01Icon);
export const ColumnsIcon = make(LayoutTwoColumnIcon);
export const CloseIcon = make(Cancel01Icon);
export const UpIcon = make(ArrowUp01Icon);
export const DownIcon = make(ArrowDown01Icon);
export const NextIcon = make(ArrowRight01Icon);
export const CheckIcon = make(Tick02Icon);
export const EditIcon = make(PencilEdit02Icon);
export const AddIcon = make(PlusSignIcon);
export const JobIcon = make(Briefcase01Icon);
export const LinkedInIcon = make(Linkedin01Icon);
export const EmailIcon = make(Mail01Icon);
export const PersonaIcon = make(UserCircleIcon);
export const CopyIcon = make(Copy01Icon);
export const SuggestionIcon = make(AiMagicIcon);
export const WarningIcon = make(AlertCircleIcon);
export const PassIcon = make(CheckmarkCircle02Icon);
export const FailIcon = make(CancelCircleIcon);
export const AlertIcon = make(Alert02Icon);
export const InfoIcon = make(InformationCircleIcon);
export const LoadingIcon = make(Loading03Icon);
export const OpenLinkIcon = make(LinkSquare02Icon);
export const HistoryIcon = make(WorkHistoryIcon);
export const DownloadIcon = make(ArrowDownToLineIcon);
export const SendIcon = make(Sent02Icon); // push to a sequencer
// HubSpot's own sprocket in its brand orange (Simple Icons, CC0): a brand mark reads faster than any glyph for "push to HubSpot".
export function HubspotIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="#FF7A59" className={className} aria-hidden>
      <path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" />
    </svg>
  );
}
export const IntegrationsIcon = make(Plug01Icon);
export const ShowIcon = make(ViewIcon);
export const HideIcon = make(ViewOffSlashIcon);
export const RunIcon = make(PlayIcon);
export const StopIcon = make(StopGlyph);
export const MoreIcon = make(MoreHorizontalIcon);
export const SortUpIcon = make(SortingAZ01Icon);
export const SortDownIcon = make(SortingZA01Icon);

// A column's icon follows its label, so the same label looks the same in every table. A label with no entry shows alone.
const SubjectIcon = make(TextIcon), DraftIcon = make(MailEdit01Icon), TimeIcon = make(Clock01Icon), LinkIcon = make(Link01Icon), RoleIcon = make(IdentityCardIcon);
export const COLUMN_ICONS: Record<string, ReturnType<typeof make>> = {
  Company: CompaniesIcon, Contact: PersonaIcon, Name: PersonaIcon, Contacts: ContactsIcon, People: PeopleIcon, Title: JobIcon,
  Persona: RoleIcon, "Lead persona": RoleIcon, Tier: make(Target02Icon), Status: make(DashedLineCircleIcon), Pain: PainsIcon,
  Points: make(StarIcon), Timing: make(Timer01Icon), Email: EmailIcon, "Email check": make(MailValidation01Icon), LinkedIn: LinkedInIcon,
  Domain: LinkIcon, Country: make(Location01Icon), Added: make(CalendarAdd01Icon), Campaign: CampaignsIcon, Campaigns: CampaignsIcon,
  Subject: SubjectIcon, "Subject 1": SubjectIcon, "Email 1": DraftIcon, "Email 2": DraftIcon, "Email 3": DraftIcon,
  Checks: make(CheckmarkBadge01Icon), Warnings: AlertIcon, Suggestions: SuggestionIcon, Suggestion: SuggestionIcon,
  Result: make(TaskDone01Icon), Error: WarningIcon, Started: TimeIcon, When: TimeIcon, Where: make(Route01Icon), Who: PersonaIcon, "Run by": PersonaIcon,
  Model: make(AiBrain01Icon), "Rows picked": make(Table01Icon), Cost: CostIcon, "Page or request": LinkIcon, Details: InfoIcon,
};
export const SkillIcon = make(PuzzleIcon);
export const AgentIcon = make(BotIcon);
// Each Knowledge page's icon. A page that means the same as a column or a sidebar item uses its icon.
export const KNOWLEDGE_ICONS: Record<string, ReturnType<typeof make>> = {
  company: CompaniesIcon, offers: make(Tag01Icon), icp: COLUMN_ICONS.Tier, personas: RoleIcon, "never-contact": make(MailBlock01Icon),
  pains: PainsIcon, messaging: make(Message01Icon), proof: COLUMN_ICONS.Checks, voice: make(Mic01Icon), rules: make(JusticeScaleIcon),
  learnings: make(BulbIcon), "past-campaigns": AnalyticsIcon, "gtm-play": make(Chess01Icon), skills: SkillIcon,
};
export function ColumnLabel({ displayName }: { displayName: string }) {
  const Icon = COLUMN_ICONS[displayName];
  return <span className="inline-flex max-w-full items-center gap-1.5 align-middle">{Icon ? <Icon className="size-3.5 shrink-0 text-faint" /> : null}<span className="truncate">{displayName}</span></span>;
}
