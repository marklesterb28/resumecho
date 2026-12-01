// Hand-written skills list (source: project): IT support, systems and MSP work, with
// synonyms and related skills. Merged with the generated O*NET list in skills.js.
//
// Each entry: id, label, alt (other names and spellings, matched as synonyms),
// related (ids of nearby skills, used to suggest where a missing skill could go),
// source ('project' = written by this project).
//
// The rest of the list is generated: see skills-onet.js and tools/build-skills.mjs.

const S = (id, label, alt = [], related = []) => ({ id, label, alt, related, source: 'project' });

export const PROJECT_SKILLS = [
  // Microsoft 365 and identity
  S('m365', 'Microsoft 365', ['office 365', 'o365', 'm365', 'microsoft office 365'], ['exchange-online', 'teams', 'sharepoint', 'onedrive']),
  S('exchange-online', 'Exchange Online', ['exchange', 'microsoft exchange', 'exchange server'], ['m365', 'email-security']),
  S('teams', 'Microsoft Teams', ['ms teams', 'teams admin'], ['m365']),
  S('sharepoint', 'SharePoint', ['sharepoint online'], ['m365', 'onedrive']),
  S('onedrive', 'OneDrive', ['onedrive for business'], ['m365', 'sharepoint']),
  S('entra-id', 'Microsoft Entra ID', ['entra id', 'entra', 'azure ad', 'azure active directory', 'aad'], ['active-directory', 'mfa', 'iam', 'sso']),
  S('active-directory', 'Active Directory', ['ad ds', 'active directory domain services', 'on-prem ad'], ['entra-id', 'group-policy', 'iam']),
  S('group-policy', 'Group Policy', ['gpo', 'group policy objects'], ['active-directory', 'windows']),
  S('intune', 'Microsoft Intune', ['intune', 'endpoint manager', 'mem', 'microsoft endpoint manager'], ['autopilot', 'mdm', 'windows']),
  S('autopilot', 'Windows Autopilot', ['autopilot'], ['intune', 'windows']),
  S('partner-center', 'Partner Center', ['microsoft partner center', 'csp'], ['m365', 'licensing']),
  S('licensing', 'Licence management', ['licensing', 'license management', 'licence management'], ['m365']),
  S('mfa', 'Multi-factor authentication', ['mfa', '2fa', 'two-factor authentication', 'multi factor authentication'], ['entra-id', 'iam']),
  S('sso', 'Single sign-on', ['sso', 'saml', 'single sign on'], ['entra-id', 'iam']),
  S('iam', 'Identity and access management', ['iam', 'identity management', 'access management', 'user provisioning', 'provisioning'], ['entra-id', 'active-directory', 'onboarding']),
  S('onboarding', 'Onboarding and offboarding', ['onboarding', 'offboarding', 'joiners movers leavers', 'jml'], ['iam']),
  S('google-workspace', 'Google Workspace', ['g suite', 'gsuite', 'google apps'], ['m365']),
  S('azure', 'Microsoft Azure', ['azure'], ['entra-id', 'powershell']),
  S('copilot', 'Microsoft Copilot', ['copilot', 'microsoft 365 copilot'], ['m365']),

  // Email security
  S('email-security', 'Email security', ['email filtering', 'anti-spam', 'phishing'], ['mimecast', 'proofpoint', 'defender-o365', 'email-auth']),
  S('mimecast', 'Mimecast', [], ['email-security']),
  S('proofpoint', 'Proofpoint', [], ['email-security']),
  S('appriver', 'AppRiver', [], ['email-security']),
  S('defender-o365', 'Microsoft Defender for Office 365', ['defender for office 365', 'mdo', 'exchange online protection', 'eop'], ['email-security', 'm365']),
  S('email-auth', 'SPF, DKIM and DMARC', ['spf', 'dkim', 'dmarc', 'email authentication'], ['email-security', 'dns']),
  S('message-trace', 'Message trace', ['message trace', 'mail flow'], ['exchange-online']),

  // ITSM and MSP tools
  S('itsm', 'IT service management', ['itsm', 'service management', 'itil'], ['servicenow', 'jira-sm', 'sla']),
  S('itil', 'ITIL', ['itil v4', 'itil 4'], ['itsm']),
  S('servicenow', 'ServiceNow', ['service now', 'snow'], ['itsm']),
  S('jira-sm', 'Jira Service Management', ['jira service desk', 'jira', 'jsm'], ['itsm']),
  S('autotask', 'Autotask PSA', ['autotask', 'datto autotask'], ['psa', 'itsm']),
  S('connectwise', 'ConnectWise', ['connectwise manage', 'connectwise psa', 'connectwise automate'], ['psa', 'rmm']),
  S('halopsa', 'HaloPSA', ['halo psa', 'haloitsm'], ['psa']),
  S('psa', 'PSA tools', ['psa', 'professional services automation'], ['itsm']),
  S('rmm', 'Remote monitoring and management', ['rmm', 'remote monitoring'], ['datto-rmm', 'kaseya-vsa', 'ninjaone']),
  S('datto-rmm', 'Datto RMM', [], ['rmm']),
  S('kaseya-vsa', 'Kaseya VSA', ['kaseya'], ['rmm']),
  S('ninjaone', 'NinjaOne', ['ninjarmm', 'ninja rmm'], ['rmm']),
  S('logicmonitor', 'LogicMonitor', [], ['monitoring']),
  S('it-glue', 'IT Glue', ['itglue'], ['documentation']),
  S('secret-server', 'Secret Server', ['delinea secret server', 'thycotic'], ['password-management']),
  S('password-management', 'Password management', ['password manager', 'keeper', 'lastpass', 'bitwarden'], ['secret-server']),
  S('sla', 'SLA management', ['sla', 'slas', 'service level agreement', 'service level agreements'], ['itsm']),
  S('ticketing', 'Ticket management', ['ticketing', 'ticket queue', 'ticket queues', 'helpdesk tickets', 'incident tickets'], ['itsm', 'helpdesk']),
  S('incident-management', 'Incident management', ['incident management', 'major incident', 'root cause analysis', 'rca', 'problem management'], ['itsm']),
  S('documentation', 'Technical documentation', ['knowledge base', 'kb articles', 'sops', 'sop', 'documentation', 'runbooks'], ['it-glue']),
  S('monitoring', 'Monitoring and alerting', ['monitoring', 'alerting'], ['logicmonitor', 'rmm']),

  // Support roles and endpoints
  S('helpdesk', 'Help desk support', ['helpdesk', 'help desk', 'service desk', 'it support', 'technical support', 'tech support', 'desktop support', 'end user support', 'end-user support', 'level 1', 'level 2', 'tier 1', 'tier 2', 't1', 't2', 'l1', 'l2'], ['ticketing', 'remote-support']),
  S('remote-support', 'Remote support', ['remote support', 'remote assistance', 'remote desktop'], ['helpdesk', 'rmm']),
  S('windows', 'Windows', ['windows 10', 'windows 11', 'microsoft windows', 'win11'], ['intune', 'group-policy']),
  S('windows-server', 'Windows Server', ['windows server 2019', 'windows server 2022'], ['active-directory']),
  S('macos', 'macOS', ['mac os', 'mac os x', 'osx', 'mac'], ['jamf']),
  S('ios', 'iOS', ['iphone', 'ipad', 'ipados'], ['mdm']),
  S('android', 'Android', [], ['mdm']),
  S('linux', 'Linux', ['ubuntu', 'debian', 'red hat', 'rhel'], []),
  S('mdm', 'Mobile device management', ['mdm', 'device management', 'endpoint management', 'uem'], ['intune', 'jamf']),
  S('jamf', 'Jamf', ['jamf pro'], ['macos', 'mdm']),
  S('bitlocker', 'BitLocker', [], ['windows', 'encryption']),
  S('encryption', 'Encryption', ['disk encryption'], ['bitlocker']),
  S('edr', 'Endpoint detection and response', ['edr', 'antivirus', 'endpoint security', 'xdr'], ['sentinelone', 'defender-endpoint']),
  S('sentinelone', 'SentinelOne', ['sentinel one', 's1'], ['edr']),
  S('defender-endpoint', 'Microsoft Defender for Endpoint', ['defender for endpoint', 'mde'], ['edr']),
  S('hardware', 'Hardware troubleshooting', ['hardware', 'printers', 'laptops', 'peripherals'], ['helpdesk']),
  S('troubleshooting', 'Troubleshooting', ['troubleshoot', 'troubleshooting', 'diagnose', 'diagnosing'], ['helpdesk']),

  // Networking and infrastructure
  S('networking', 'Networking', ['network', 'networks', 'tcp/ip', 'tcp ip', 'lan', 'wan', 'wi-fi', 'wifi', 'vlan', 'vlans'], ['dns', 'dhcp', 'vpn', 'firewall']),
  S('dns', 'DNS', ['domain name system'], ['networking', 'email-auth']),
  S('dhcp', 'DHCP', [], ['networking']),
  S('vpn', 'VPN', ['virtual private network'], ['networking']),
  S('firewall', 'Firewalls', ['firewall', 'fortinet', 'fortigate', 'sonicwall', 'meraki'], ['networking']),
  S('ubiquiti', 'Ubiquiti', ['unifi'], ['networking']),
  S('ruckus', 'Ruckus', [], ['networking']),
  S('powershell', 'PowerShell', ['powershell scripting', 'ps1'], ['scripting']),
  S('scripting', 'Scripting', ['scripting', 'automation', 'bash', 'python'], ['powershell']),
  S('virtualization', 'Virtualization', ['vmware', 'hyper-v', 'proxmox', 'esxi', 'virtual machines'], ['windows-server']),
  S('docker', 'Docker', ['docker compose', 'containers'], ['linux']),
  S('backup', 'Backup and recovery', ['backup', 'backups', 'disaster recovery', 'veeam', 'datto bcdr'], []),
  S('cloudflare', 'Cloudflare', [], ['dns']),
  S('tailscale', 'Tailscale', [], ['vpn']),
  S('ansible', 'Ansible', [], ['scripting']),

  // Certifications people search for
  S('az-900', 'AZ-900 Azure Fundamentals', ['az-900', 'az900'], ['azure']),
  S('ms-900', 'MS-900 Microsoft 365 Fundamentals', ['ms-900', 'ms900'], ['m365']),
  S('az-104', 'AZ-104 Azure Administrator', ['az-104', 'az104'], ['azure']),
  S('md-102', 'MD-102 Endpoint Administrator', ['md-102', 'md102'], ['intune']),
  S('sc-300', 'SC-300 Identity and Access Administrator', ['sc-300', 'sc300'], ['entra-id']),
  S('comptia-a', 'CompTIA A+', ['a+', 'comptia a+'], ['helpdesk']),
  S('comptia-net', 'CompTIA Network+', ['network+'], ['networking']),
  S('comptia-sec', 'CompTIA Security+', ['security+'], ['edr']),

  // Soft skills often in IT support ads
  S('customer-service', 'Customer service', ['customer service', 'customer support', 'customer satisfaction', 'csat', 'customer-facing'], ['communication']),
  S('communication', 'Communication', ['communication skills', 'written communication', 'verbal communication', 'communicate'], []),
  S('training', 'Training users', ['training', 'end user training', 'user training', 'mentoring', 'mentored'], ['communication']),
  S('leadership', 'Team leadership', ['team lead', 'team leader', 'leadership', 'supervised', 'led a team'], []),
  S('after-hours', 'After-hours and on-call', ['on-call', 'on call', 'after-hours', 'after hours', 'weekend', 'shift work', 'rotating shifts'], []),

  // Accounting tools common in PH/AU/NZ ads that the O*NET list (US-based) does not name
  S('xero', 'Xero', ['xero accounting'], ['myob']),
  S('myob', 'MYOB', [], ['xero']),
];
