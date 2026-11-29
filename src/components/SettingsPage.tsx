import React, { useState } from 'react';
import {
  Building2,
  Users,
  Bell,
  Blocks,
  Cpu,
  CreditCard,
  Shield,
  FileText,
  Search,
  Plus,
  Download,
  Check,
  ChevronRight,
  Lock,
  ExternalLink,
  HelpCircle,
  Sparkles,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Clock,
  MoreVertical,
  Mail,
  Key,
  ShieldCheck,
  RefreshCw,
  X
} from 'lucide-react';

interface SettingsPageProps {
  onNavigate?: (tab: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNavigate }) => {
  const [activeSubTab, setActiveSubTab] = useState<
    'team' | 'ai' | 'integrations' | 'billing' | 'security' | 'audit' | 'organization' | 'notifications'
  >('team');

  // AI automation toggles state
  const [agentsRunning, setAgentsRunning] = useState(true);
  const [policies, setPolicies] = useState({
    requireReason: true,
    explainEvery: true,
    weeklyReport: true,
    learnFromEdits: true
  });

  // Autonomy levels for capabilities
  const [capabilityLevels, setCapabilityLevels] = useState<{ [key: string]: string }>({
    assign_drivers: 'Approve first',
    eta_updates: 'Autonomous',
    rebook: 'Approve first',
    maintenance: 'Approve first',
    cancel: 'Approve first'
  });

  const subTabs = [
    { id: 'organization', label: 'Organization', icon: Building2 },
    { id: 'team', label: 'Team & roles', icon: Users },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'integrations', label: 'Integrations', icon: Blocks },
    { id: 'ai', label: 'AI & automation', icon: Cpu },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'audit', label: 'Audit logs', icon: FileText }
  ];

  const teamMembers = [
    {
      id: '1',
      name: 'Sarah Bennett',
      email: 'sarah.bennett@westbay.com',
      avatar: '/avatar-sarah.png',
      role: 'Operations Manager',
      roleColor: 'bg-[#6C3BFF] text-white',
      scope: 'All regions',
      approvals: 'All high-impact actions',
      lastActive: 'Now',
      twoFactor: true
    },
    {
      id: '2',
      name: 'Olivia Grant',
      email: 'olivia.grant@westbay.com',
      avatar: '/avatar-emily.png',
      role: 'Admin',
      roleColor: 'bg-[#111113] text-white',
      scope: 'All regions',
      approvals: 'Settings and billing',
      lastActive: '12 min ago',
      twoFactor: true
    },
    {
      id: '3',
      name: 'James Whitaker',
      email: 'james.whitaker@westbay.com',
      avatar: '/avatar-marcus.png',
      role: 'Dispatcher',
      roleColor: 'bg-[#E0E7FF] text-[#3730A3]',
      scope: 'Bay Area',
      approvals: 'Dispatch and routing',
      lastActive: 'Now',
      twoFactor: true
    },
    {
      id: '4',
      name: 'Hannah Price',
      email: 'hannah.price@westbay.com',
      avatar: '/avatar-emily.png',
      role: 'Dispatcher',
      roleColor: 'bg-[#E0E7FF] text-[#3730A3]',
      scope: 'Sacramento Valley',
      approvals: 'Dispatch and routing',
      lastActive: '1 h ago',
      twoFactor: true
    },
    {
      id: '5',
      name: 'Priya Nair',
      email: 'priya.nair@westbay.com',
      avatar: '/avatar-sarah.png',
      role: 'Customer Manager',
      roleColor: 'bg-[#DCFCE7] text-[#166534]',
      scope: 'All regions',
      approvals: 'Customer comms',
      lastActive: '3 h ago',
      twoFactor: true
    },
    {
      id: '6',
      name: 'Kevin O\'Brien',
      email: 'kevin.obrien@westbay.com',
      avatar: '/avatar-luis.png',
      role: 'Fleet Manager',
      roleColor: 'bg-[#FEF3C7] text-[#92400E]',
      scope: 'Northern CA',
      approvals: 'Maintenance under $2,500',
      lastActive: 'Yesterday',
      twoFactor: true
    }
  ];

  const auditEvents = [
    {
      id: 'evt-1',
      time: '11:51:20 AM',
      actor: 'Exception Agent',
      action: 'Prepared rebooking proposal for SF-48612',
      target: 'SF-48612 (Atlas Home Goods)',
      type: 'AI Action'
    },
    {
      id: 'evt-2',
      time: '11:41:04 AM',
      actor: 'Dispatch Agent',
      action: 'Proposed load assignment SF-49305 to Luis Hernandez',
      target: 'Driver Luis Hernandez',
      type: 'AI Action'
    },
    {
      id: 'evt-3',
      time: '11:34:18 AM',
      actor: 'Route Agent',
      action: 'Recommended I-680 detour to avoid Vallejo traffic',
      target: 'SF-48291 (Marcus Johnson)',
      type: 'AI Action'
    },
    {
      id: 'evt-4',
      time: '11:20:00 AM',
      actor: 'Customer Agent',
      action: 'Sent automated ETA notification to Vertex Commerce',
      target: 'SF-49120',
      type: 'Autonomous'
    },
    {
      id: 'evt-5',
      time: '10:58:12 AM',
      actor: 'Fleet Agent',
      action: 'Flagged reefer temperature drift alert on V-077',
      target: 'Vehicle V-077',
      type: 'Anomaly'
    },
    {
      id: 'evt-6',
      time: '09:44:00 AM',
      actor: 'Sarah Bennett',
      action: 'Approved driver reassignment for Emily Rodriguez',
      target: 'SF-49281',
      type: 'Approval'
    }
  ];

  return (
    <div className="flex-1 min-h-screen bg-[#F8F9FA] text-[#111113] font-sans flex flex-col">
      {/* Top Header */}
      <header className="h-[72px] px-8 bg-white border-b border-[#ECECED] flex items-center justify-between shrink-0">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
            SETTINGS / {subTabs.find(t => t.id === activeSubTab)?.label.toUpperCase()}
          </div>
          <h1 className="text-[26px] font-light text-[#111113] tracking-tight">Settings</h1>
        </div>

        <div className="flex items-center gap-3">
          {activeSubTab === 'team' ? (
            <>
              <button className="h-9 px-3.5 bg-white border border-[#E4E4E7] hover:bg-[#F4F4F5] text-[#111113] rounded-full text-xs font-medium flex items-center gap-2 transition-colors">
                <Download className="w-3.5 h-3.5 text-[#71717A]" />
                <span>Export audit log</span>
              </button>
              <button className="h-9 px-4 bg-[#6C3BFF] hover:bg-[#582CD6] text-white rounded-full text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors">
                <Plus className="w-3.5 h-3.5" />
                <span>Invite member</span>
              </button>
            </>
          ) : activeSubTab === 'ai' ? (
            <>
              <button
                onClick={() => setActiveSubTab('audit')}
                className="h-9 px-3.5 bg-white border border-[#E4E4E7] hover:bg-[#F4F4F5] text-[#111113] rounded-full text-xs font-medium flex items-center gap-2 transition-colors"
              >
                <span>View audit log</span>
              </button>
              <button className="h-9 px-4 bg-[#111113] hover:bg-black text-white rounded-full text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors">
                <Check className="w-3.5 h-3.5" />
                <span>Save changes</span>
              </button>
            </>
          ) : null}

          {/* Bell with badge */}
          <div className="relative">
            <button className="w-9 h-9 rounded-full bg-white border border-[#E4E4E7] flex items-center justify-center hover:bg-[#F4F4F5] transition-colors">
              <Bell className="w-4 h-4 text-[#111113]" />
            </button>
            <span className="absolute -top-1 -right-1 bg-[#F0484A] text-white text-[10px] font-mono font-medium rounded-full w-4 h-4 flex items-center justify-center border-2 border-white">
              12
            </span>
          </div>

          {/* Help icon */}
          <button className="w-9 h-9 rounded-full bg-white border border-[#E4E4E7] flex items-center justify-center text-[#71717A] hover:bg-[#F4F4F5] transition-colors">
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Settings Layout (Sidebar Subnav on Left + Subtab Content on Right) */}
      <div className="p-8 flex-1 flex gap-8 overflow-y-auto">
        {/* Left Subnav Rail */}
        <div className="w-[200px] shrink-0 space-y-1">
          {subTabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as any)}
                className={`w-full h-10 px-3.5 rounded-xl text-xs font-medium flex items-center gap-3 transition-colors ${
                  isActive
                    ? 'bg-white text-[#111113] shadow-sm font-semibold'
                    : 'text-[#71717A] hover:text-[#111113] hover:bg-white/60'
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${
                    isActive ? 'text-[#6C3BFF]' : 'text-[#8E8E93]'
                  }`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Area */}
        <div className="flex-1 min-w-0">
          {/* TAB 1: TEAM & ROLES */}
          {activeSubTab === 'team' && (
            <div className="space-y-6">
              {/* Header Box */}
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#111113]">Team & roles</h2>
                  <p className="text-xs text-[#71717A] mt-1 max-w-2xl leading-relaxed">
                    6 members and 1 pending invite · SSO with Okta · 2FA on for everyone. Roles decide what people can see and which AI actions they can approve.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8F8CE] text-[#3B6506] text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B6506]" />
                    SSO enforced
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8F8CE] text-[#3B6506] text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B6506]" />
                    2FA 100%
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F4F5] text-[#52525B] text-xs font-medium">
                    <Clock className="w-3 h-3 text-[#71717A]" />
                    Session 12h
                  </span>
                </div>
              </div>

              {/* Members Table */}
              <div className="bg-white rounded-2xl border border-[#ECECED] overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] border-b border-[#ECECED] text-[10px] font-mono text-[#71717A] uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-5">MEMBER</th>
                      <th className="py-3 px-4">ROLE</th>
                      <th className="py-3 px-4">SCOPE</th>
                      <th className="py-3 px-4">AI APPROVALS</th>
                      <th className="py-3 px-4">LAST ACTIVE</th>
                      <th className="py-3 px-4">2FA</th>
                      <th className="py-3 px-4 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F4F5]">
                    {teamMembers.map(member => (
                      <tr key={member.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <img
                              src={member.avatar}
                              alt={member.name}
                              className="w-8 h-8 rounded-full object-cover border border-[#E4E4E7]"
                            />
                            <div>
                              <div className="font-semibold text-[#111113]">{member.name}</div>
                              <div className="text-[11px] text-[#71717A]">{member.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${member.roleColor}`}>
                            {member.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[#52525B] font-medium">{member.scope}</td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 text-xs text-[#111113]">
                            <Lock className="w-3 h-3 text-[#6C3BFF]" />
                            <span>{member.approvals}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[#71717A]">{member.lastActive}</td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#10B981]">
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>On</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#A1A1AA] hover:text-[#111113] cursor-pointer">
                          <MoreVertical className="w-4 h-4 inline" />
                        </td>
                      </tr>
                    ))}

                    {/* Pending Invite Row */}
                    <tr className="bg-[#FAF9FD] text-[#52525B]">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full border border-dashed border-[#A1A1AA] flex items-center justify-center text-[#71717A]">
                            <Mail className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="font-medium text-[#111113]">dana.ortiz@westbay.com</div>
                            <div className="text-[11px] text-[#71717A]">
                              Invited as Dispatcher by Sarah Bennett · expires in 3 days
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-[#E0E7FF] text-[#3730A3]">
                          Dispatcher
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#71717A]">Pending</td>
                      <td className="py-3.5 px-4 text-[#71717A]">—</td>
                      <td className="py-3.5 px-4 text-[#71717A]">Invite sent</td>
                      <td className="py-3.5 px-4 text-[#71717A]">—</td>
                      <td className="py-3.5 px-4 text-right">
                        <button className="text-xs text-[#6C3BFF] font-medium hover:underline mr-3">
                          Resend
                        </button>
                        <button className="text-xs text-[#F0484A] font-medium hover:underline">
                          Cancel
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Roles Summary Cards */}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white rounded-xl p-4 border border-[#ECECED]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#111113]">Admin</span>
                    <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#52525B]">
                      1
                    </span>
                  </div>
                  <p className="text-[11px] text-[#71717A]">
                    Full access, billing and AI policy control across the entire organization.
                  </p>
                </div>

                <div className="bg-white rounded-xl p-4 border border-[#ECECED]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#111113]">Dispatcher</span>
                    <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#52525B]">
                      3
                    </span>
                  </div>
                  <p className="text-[11px] text-[#71717A]">
                    Dispatch and routing management, reassignments, customer communications.
                  </p>
                </div>

                <div className="bg-white rounded-xl p-4 border border-[#ECECED]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#111113]">Fleet Manager</span>
                    <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#52525B]">
                      1
                    </span>
                  </div>
                  <p className="text-[11px] text-[#71717A]">
                    Vehicles health, maintenance approvals up to $2,500, driver assignments.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AI & AUTOMATION */}
          {activeSubTab === 'ai' && (
            <div className="space-y-6">
              {/* Header */}
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <h2 className="text-lg font-semibold text-[#111113]">AI & automation</h2>
                <p className="text-xs text-[#71717A] mt-1 max-w-2xl leading-relaxed">
                  Decide how far each agent can go on its own. Every action above Draft is logged with its reason, data and approver.
                </p>

                {/* Autonomy Ladder Row */}
                <div className="grid grid-cols-5 gap-3 mt-6">
                  {[
                    { title: 'Observe', desc: 'Watches and reports only.' },
                    { title: 'Recommend', desc: 'Suggests actions with reasons.' },
                    { title: 'Draft', desc: 'Prepares messages and plans for review.' },
                    { title: 'Approve first', desc: 'Acts after a named person approves.', defaultTag: 'Default', active: true },
                    { title: 'Autonomous', desc: 'Acts within guardrails and reports back.' }
                  ].map((level, idx) => (
                    <div
                      key={level.title}
                      className={`p-3.5 rounded-xl border text-xs transition-all ${
                        level.active
                          ? 'border-[#6C3BFF] bg-[#F8F6FF] shadow-sm'
                          : 'border-[#ECECED] bg-[#FDFDFD]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className={`font-semibold ${level.active ? 'text-[#6C3BFF]' : 'text-[#111113]'}`}>
                          {level.title}
                        </span>
                        {level.defaultTag && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#6C3BFF] text-white">
                            {level.defaultTag}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#71717A] leading-normal">{level.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Grid: Permissions by capability (left 7) + Policies & Approvers (right 5) */}
              <div className="grid grid-cols-12 gap-6 items-start">
                {/* Left 7 cols: Permissions by capability */}
                <div className="col-span-7 bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-[#111113]">Permissions by capability</h3>
                      <p className="text-[11px] text-[#71717A]">
                        Applies to all six agents. Agent pages can only lower these limits.
                      </p>
                    </div>
                    <button className="text-[11px] text-[#6C3BFF] hover:underline font-medium">
                      Reset to recommended
                    </button>
                  </div>

                  {/* Capability List */}
                  <div className="space-y-3 pt-2">
                    {[
                      {
                        key: 'assign_drivers',
                        title: 'Assign and reassign drivers',
                        agent: 'Dispatch Agent'
                      },
                      {
                        key: 'eta_updates',
                        title: 'Send routine ETA updates',
                        agent: 'Customer Agent · same window'
                      },
                      {
                        key: 'rebook',
                        title: 'Rebook deliveries',
                        agent: 'Exception Agent'
                      },
                      {
                        key: 'maintenance',
                        title: 'Book preventive maintenance',
                        agent: 'Fleet Agent · under $500'
                      },
                      {
                        key: 'cancel',
                        title: 'Cancel shipments',
                        agent: 'All agents'
                      }
                    ].map(cap => {
                      const current = capabilityLevels[cap.key] || 'Approve first';
                      const options = ['Observe', 'Recommend', 'Draft', 'Approve first', 'Autonomous'];

                      return (
                        <div
                          key={cap.key}
                          className="p-3 bg-[#F9FAFB] rounded-xl border border-[#ECECED] space-y-2.5"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="text-xs font-semibold text-[#111113]">{cap.title}</div>
                              <div className="text-[10px] font-mono text-[#71717A]">{cap.agent}</div>
                            </div>
                            <span className="text-[11px] font-medium text-[#6C3BFF] bg-[#EEE9FF] px-2 py-0.5 rounded-full">
                              {current}
                            </span>
                          </div>

                          {/* 5-step selector */}
                          <div className="grid grid-cols-5 gap-1 bg-[#ECECED]/60 p-1 rounded-lg">
                            {options.map(opt => (
                              <button
                                key={opt}
                                onClick={() =>
                                  setCapabilityLevels(prev => ({ ...prev, [cap.key]: opt }))
                                }
                                className={`py-1 text-[10px] font-medium rounded-md transition-all ${
                                  current === opt
                                    ? 'bg-white text-[#111113] shadow-sm font-semibold'
                                    : 'text-[#71717A] hover:text-[#111113]'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Data Access Pills */}
                  <div className="pt-4 border-t border-[#ECECED]">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <div className="text-xs font-semibold text-[#111113]">Data access</div>
                        <div className="text-[10px] text-[#71717A]">
                          What agents can read to make decisions
                        </div>
                      </div>
                      <button className="text-[11px] text-[#6C3BFF] hover:underline font-medium">
                        Manage sources
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Shipments & loads', granted: true },
                        { label: 'GPS & ELD telemetry', granted: true },
                        { label: 'Customer CRM', granted: true },
                        { label: 'Messages & email', granted: true },
                        { label: 'Documents', granted: true },
                        { label: 'Traffic & weather feeds', granted: true },
                        { label: 'Payroll', granted: false },
                        { label: 'HR records', granted: false },
                        { label: 'Medical data', granted: false }
                      ].map(pill => (
                        <span
                          key={pill.label}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                            pill.granted
                              ? 'bg-[#E8F8CE] text-[#3B6506]'
                              : 'bg-[#F4F4F5] text-[#A1A1AA] line-through'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              pill.granted ? 'bg-[#3B6506]' : 'bg-[#A1A1AA]'
                            }`}
                          />
                          {pill.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right 5 cols: Agent master switch, Who approves, Policies */}
                <div className="col-span-5 space-y-4">
                  {/* Master kill switch card */}
                  <div className="bg-[#111113] text-white rounded-2xl p-4 shadow-sm flex items-start justify-between">
                    <div>
                      <div className="text-xs font-semibold">All agents running</div>
                      <div className="text-[10px] text-[#A1A1AA] mt-0.5">
                        6 active · last paused Sep 18
                      </div>
                      <p className="text-[11px] text-[#D4D4D8] mt-2 leading-relaxed">
                        Pausing stops every agent action instantly. Recommendations already sent stay visible.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-3">
                      <input
                        type="checkbox"
                        checked={agentsRunning}
                        onChange={e => setAgentsRunning(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-neutral-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#6C3BFF]"></div>
                    </label>
                  </div>

                  {/* Who approves card */}
                  <div className="bg-white rounded-2xl p-5 border border-[#ECECED] shadow-sm space-y-3">
                    <div className="text-xs font-semibold text-[#111113]">Who approves</div>
                    <p className="text-[10px] text-[#71717A]">
                      Routed by action type, with a fallback backup
                    </p>

                    <div className="space-y-3 pt-1 text-xs">
                      <div className="flex items-center justify-between pb-2 border-b border-[#F4F4F5]">
                        <div>
                          <div className="text-[#111113] font-medium">Dispatch and routing</div>
                          <div className="text-[10px] text-[#71717A]">Backup: Sarah Bennett</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <img
                            src="/avatar-marcus.png"
                            alt="James"
                            className="w-5 h-5 rounded-full object-cover"
                          />
                          <span className="font-medium text-[#111113]">James Whitaker</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pb-2 border-b border-[#F4F4F5]">
                        <div>
                          <div className="text-[#111113] font-medium">Customer messages</div>
                          <div className="text-[10px] text-[#71717A]">Backup: Olivia Grant</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <img
                            src="/avatar-sarah.png"
                            alt="Priya"
                            className="w-5 h-5 rounded-full object-cover"
                          />
                          <span className="font-medium text-[#111113]">Priya Nair</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pb-2 border-b border-[#F4F4F5]">
                        <div>
                          <div className="text-[#111113] font-medium">Maintenance $500 to $2,500</div>
                          <div className="text-[10px] text-[#71717A]">Backup: Sarah Bennett</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <img
                            src="/avatar-luis.png"
                            alt="Kevin"
                            className="w-5 h-5 rounded-full object-cover"
                          />
                          <span className="font-medium text-[#111113]">Kevin O'Brien</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[#111113] font-medium">Cost impact over $2,500</div>
                          <div className="text-[10px] text-[#71717A]">Backup: none</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <img
                            src="/avatar-sarah.png"
                            alt="Sarah"
                            className="w-5 h-5 rounded-full object-cover"
                          />
                          <span className="font-medium text-[#111113]">Sarah Bennett</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Policies card */}
                  <div className="bg-white rounded-2xl p-5 border border-[#ECECED] shadow-sm space-y-3">
                    <div className="text-xs font-semibold text-[#111113]">Policies</div>

                    <div className="space-y-3 text-xs">
                      {[
                        {
                          key: 'requireReason',
                          title: 'Require a reason on overrides',
                          sub: 'Improves agent learning'
                        },
                        {
                          key: 'explainEvery',
                          title: 'Explain every recommendation',
                          sub: 'What happened, why, impact'
                        },
                        {
                          key: 'weeklyReport',
                          title: 'Weekly accuracy report',
                          sub: 'Mondays 8:00 AM to admins'
                        },
                        {
                          key: 'learnFromEdits',
                          title: 'Let agents learn from edits',
                          sub: 'Uses your team\'s changes'
                        }
                      ].map(policy => (
                        <div key={policy.key} className="flex items-center justify-between">
                          <div>
                            <div className="text-[#111113] font-medium">{policy.title}</div>
                            <div className="text-[10px] text-[#71717A]">{policy.sub}</div>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={(policies as any)[policy.key]}
                              onChange={e =>
                                setPolicies(p => ({ ...p, [policy.key]: e.target.checked }))
                              }
                              className="sr-only peer"
                            />
                            <div className="w-8 h-4 bg-neutral-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-[#6C3BFF]"></div>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INTEGRATIONS */}
          {activeSubTab === 'integrations' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-[#111113]">Connected integrations</h2>
                    <p className="text-xs text-[#71717A] mt-1 max-w-2xl leading-relaxed">
                      Connect your telematics, ELD devices, maps, and back-office tools so AI agents have real-time ground truth.
                    </p>
                  </div>
                  <button className="h-9 px-4 bg-[#6C3BFF] text-white rounded-full text-xs font-medium flex items-center gap-1.5 shadow-sm">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add integration</span>
                  </button>
                </div>
              </div>

              {/* Integrations Grid (9 items) */}
              <div className="grid grid-cols-3 gap-4">
                {[
                  {
                    name: 'Samsara',
                    category: 'Telematics & ELD',
                    desc: 'Real-time vehicle GPS, engine diagnostics, HOS clocks, and dashcam telemetry.',
                    status: 'Connected · Syncing every 5s',
                    active: true
                  },
                  {
                    name: 'Google Maps Platform',
                    category: 'Routes & Geocoding',
                    desc: 'Live traffic congestion, dynamic rerouting matrices, and address validation.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'Caltrans QuickMap',
                    category: 'California Highway Feeds',
                    desc: 'Lane closures, highway incident reports, chain controls, and CHP dispatch logs.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'Salesforce CRM',
                    category: 'Customer Records',
                    desc: 'Sync accounts, delivery window commitments, and customer contacts.',
                    status: 'Connected · Last synced 12m ago',
                    active: true
                  },
                  {
                    name: 'Google Workspace',
                    category: 'Email & Documents',
                    desc: 'Automated customer emails, shared delivery calendars, and Drive document storage.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'Twilio',
                    category: 'SMS & WhatsApp',
                    desc: 'Instant driver messaging, two-way ETA updates, and automated exception escalations.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'QuickBooks Online',
                    category: 'Accounting & Invoicing',
                    desc: 'Sync bills of lading, detention fee accruals, and customer invoices.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'WEX Fleet Card',
                    category: 'Fuel & Expenses',
                    desc: 'Automated fuel transaction ingestion, IFTA tax calculation, and fraud flags.',
                    status: 'Connected · Active',
                    active: true
                  },
                  {
                    name: 'Slack',
                    category: 'Team Notifications',
                    desc: 'Dispatch alerts, agent approval buttons, and daily operations summaries in #dispatch-ops.',
                    status: 'Connected · #dispatch-ops',
                    active: true
                  }
                ].map(item => (
                  <div
                    key={item.name}
                    className="bg-white rounded-2xl p-5 border border-[#ECECED] shadow-sm flex flex-col justify-between hover:border-[#6C3BFF]/40 transition-all"
                  >
                    <div>
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <div className="text-xs font-mono uppercase tracking-wider text-[#71717A]">
                            {item.category}
                          </div>
                          <div className="text-base font-semibold text-[#111113] mt-0.5">
                            {item.name}
                          </div>
                        </div>
                        <span className="w-2 h-2 rounded-full bg-[#10B981] mt-1.5" />
                      </div>
                      <p className="text-xs text-[#71717A] leading-relaxed mt-2">{item.desc}</p>
                    </div>

                    <div className="mt-5 pt-3 border-t border-[#F4F4F5] flex items-center justify-between text-xs">
                      <span className="text-[11px] text-[#10B981] font-medium flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[2.5]" />
                        {item.status}
                      </span>
                      <button className="text-[#71717A] hover:text-[#111113] font-medium text-[11px]">
                        Configure
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: BILLING */}
          {activeSubTab === 'billing' && (
            <div className="space-y-6">
              {/* Header Plan Summary */}
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-start justify-between">
                <div>
                  <div className="text-xs font-mono text-[#6C3BFF] uppercase tracking-wider font-semibold">
                    CURRENT PLAN
                  </div>
                  <div className="text-2xl font-semibold text-[#111113] mt-1">Scale (Yearly)</div>
                  <p className="text-xs text-[#71717A] mt-1">
                    $2,650 / month billed annually · Renews Nov 1, 2025 · 6 active AI agents included
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="px-4 py-2 border border-[#E4E4E7] text-xs font-medium rounded-full hover:bg-[#F4F4F5]">
                    Change plan
                  </button>
                  <button className="px-4 py-2 bg-[#111113] text-white text-xs font-medium rounded-full hover:bg-black">
                    Manage payment
                  </button>
                </div>
              </div>

              {/* Usage Stats */}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-[#ECECED]">
                  <div className="text-xs text-[#71717A]">Monthly Shipments</div>
                  <div className="text-2xl font-light text-[#111113] mt-1">1,284 / 2,500</div>
                  <div className="w-full bg-[#F4F4F5] h-1.5 rounded-full mt-3 overflow-hidden">
                    <div className="bg-[#6C3BFF] h-full rounded-full" style={{ width: '51%' }} />
                  </div>
                  <div className="text-[11px] text-[#71717A] mt-2">51% used · resets Nov 1</div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-[#ECECED]">
                  <div className="text-xs text-[#71717A]">Active Fleet Vehicles</div>
                  <div className="text-2xl font-light text-[#111113] mt-1">86 / 100</div>
                  <div className="w-full bg-[#F4F4F5] h-1.5 rounded-full mt-3 overflow-hidden">
                    <div className="bg-[#10B981] h-full rounded-full" style={{ width: '86%' }} />
                  </div>
                  <div className="text-[11px] text-[#71717A] mt-2">14 vehicle slots available</div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-[#ECECED]">
                  <div className="text-xs text-[#71717A]">AI Autonomous Actions</div>
                  <div className="text-2xl font-light text-[#111113] mt-1">38,410 / Unlimited</div>
                  <div className="w-full bg-[#F4F4F5] h-1.5 rounded-full mt-3 overflow-hidden">
                    <div className="bg-[#C4F03A] h-full rounded-full" style={{ width: '100%' }} />
                  </div>
                  <div className="text-[11px] text-[#71717A] mt-2">No throttle limits</div>
                </div>
              </div>

              {/* Invoices Table */}
              <div className="bg-white rounded-2xl border border-[#ECECED] overflow-hidden shadow-sm">
                <div className="p-5 border-b border-[#ECECED]">
                  <h3 className="text-sm font-semibold text-[#111113]">Invoice history</h3>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] border-b border-[#ECECED] text-[10px] font-mono text-[#71717A] uppercase">
                    <tr>
                      <th className="py-3 px-5">DATE</th>
                      <th className="py-3 px-4">AMOUNT</th>
                      <th className="py-3 px-4">STATUS</th>
                      <th className="py-3 px-4">INVOICE NUMBER</th>
                      <th className="py-3 px-4 text-right">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F4F5]">
                    {[
                      { date: 'Oct 1, 2024', amount: '$2,650.00', status: 'Paid', num: 'INV-2024-0010' },
                      { date: 'Sep 1, 2024', amount: '$2,650.00', status: 'Paid', num: 'INV-2024-0009' },
                      { date: 'Aug 1, 2024', amount: '$2,650.00', status: 'Paid', num: 'INV-2024-0008' }
                    ].map(inv => (
                      <tr key={inv.num} className="hover:bg-[#F9FAFB]">
                        <td className="py-3.5 px-5 font-medium text-[#111113]">{inv.date}</td>
                        <td className="py-3.5 px-4 font-mono font-medium">{inv.amount}</td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-[#E8F8CE] text-[#3B6506] text-[10px] font-medium">
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[#71717A]">{inv.num}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button className="text-[#6C3BFF] font-medium hover:underline text-xs flex items-center gap-1 ml-auto">
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: SECURITY */}
          {activeSubTab === 'security' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <h2 className="text-lg font-semibold text-[#111113]">Security & compliance</h2>
                <p className="text-xs text-[#71717A] mt-1 max-w-2xl leading-relaxed">
                  Enterprise-grade authentication, IP allowlists, session policies, and SOC 2 Type II controls.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-[#ECECED] space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-semibold text-[#111113]">Single Sign-On (SSO)</div>
                      <div className="text-xs text-[#71717A] mt-0.5">Okta SAML 2.0 connection</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#E8F8CE] text-[#3B6506] text-[11px] font-medium">
                      Enforced
                    </span>
                  </div>
                  <p className="text-xs text-[#52525B]">
                    All team members must authenticate via your company Okta portal with hardware-backed WebAuthn.
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-[#ECECED] space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-semibold text-[#111113]">Two-Factor Authentication</div>
                      <div className="text-xs text-[#71717A] mt-0.5">Mandatory for all roles</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#E8F8CE] text-[#3B6506] text-[11px] font-medium">
                      100% active
                    </span>
                  </div>
                  <p className="text-xs text-[#52525B]">
                    Enforces authenticator app (TOTP) or FIDO2 security keys for administrative tasks and approvals.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: AUDIT LOGS */}
          {activeSubTab === 'audit' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#111113]">Audit logs</h2>
                  <p className="text-xs text-[#71717A] mt-1 max-w-2xl leading-relaxed">
                    Cryptographically immutable log of every human and AI agent decision across your fleet.
                  </p>
                </div>
                <button className="h-9 px-3.5 bg-white border border-[#E4E4E7] hover:bg-[#F4F4F5] text-[#111113] rounded-full text-xs font-medium flex items-center gap-2 transition-colors">
                  <Download className="w-3.5 h-3.5 text-[#71717A]" />
                  <span>Export CSV</span>
                </button>
              </div>

              {/* Log Table */}
              <div className="bg-white rounded-2xl border border-[#ECECED] overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] border-b border-[#ECECED] text-[10px] font-mono text-[#71717A] uppercase">
                    <tr>
                      <th className="py-3 px-5">TIMESTAMP</th>
                      <th className="py-3 px-4">ACTOR</th>
                      <th className="py-3 px-4">ACTION & EVENT</th>
                      <th className="py-3 px-4">TARGET</th>
                      <th className="py-3 px-4 text-right">TYPE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F4F5]">
                    {auditEvents.map(evt => (
                      <tr key={evt.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-5 font-mono text-[#71717A] text-[11px]">{evt.time}</td>
                        <td className="py-3 px-4 font-semibold text-[#111113]">{evt.actor}</td>
                        <td className="py-3 px-4 text-[#27272A]">{evt.action}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#71717A]">{evt.target}</td>
                        <td className="py-3 px-4 text-right">
                          <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#F4F4F5] text-[#52525B]">
                            {evt.type}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7 & 8: ORGANIZATION & NOTIFICATIONS */}
          {(activeSubTab === 'organization' || activeSubTab === 'notifications') && (
            <div className="bg-white rounded-2xl p-8 border border-[#ECECED] shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-6">
              <h2 className="text-lg font-semibold text-[#111113]">
                {subTabs.find(t => t.id === activeSubTab)?.label}
              </h2>
              <p className="text-xs text-[#71717A] leading-relaxed">
                Configure your organization profile, legal addresses, notification routing, and automated webhook endpoints.
              </p>
              <div className="p-4 bg-[#F8F9FA] rounded-xl border border-[#ECECED] text-xs text-[#52525B]">
                All configurations are synced in real-time across your fleet operations desk.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
