// 화면에 쓰는 아이콘. 외부에서 받아 오지 않고 여기에 그려 둔다. 모두 장식이라 화면 낭독기에는 읽히지 않는다.

interface IconProps {
  className?: string;
}

function line(...paths: string[]) {
  return function Icon({ className = "size-5" }: IconProps) {
    return (
      <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}

export const HomeIcon = line("M4 11.2 12 4.5l8 6.7", "M6 9.8V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.8", "M10 20v-5h4v5");
export const ClipboardIcon = line("M9 5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2", "M9.5 3.5h5a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.5.5h-5A.5.5 0 0 1 9 6V4a.5.5 0 0 1 .5-.5Z", "M9 11.5h6M9 15.5h4");
export const WalletIcon = line("M5.5 7H18a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6.5A1.5 1.5 0 0 1 5.5 5H16v2", "M20 11.5h-4a1.75 1.75 0 0 0 0 3.5h4");
export const CalculatorIcon = line("M7 3.5h10A1.5 1.5 0 0 1 18.5 5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z", "M9 7.5h6", "M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01");
export const BellIcon = line("M6.5 10a5.5 5.5 0 0 1 11 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5Z", "M10 19.5a2.2 2.2 0 0 0 4 0");
export const UserIcon = line("M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Z", "M4.5 20c.6-3.6 3.7-5.5 7.5-5.5s6.9 1.9 7.5 5.5");
export const UsersIcon = line("M9 11a3.25 3.25 0 1 0 0-6.5A3.25 3.25 0 0 0 9 11Z", "M3 19.5c.5-3.2 3-5 6-5s5.5 1.8 6 5", "M15.5 4.8a3.25 3.25 0 0 1 0 5.9M17.5 14.9c1.9.7 3.2 2.3 3.5 4.6");
export const CalendarIcon = line("M6 5.5h12A1.5 1.5 0 0 1 19.5 7v11.5A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 6 5.5Z", "M4.5 10h15M8.5 3.5v4M15.5 3.5v4");
export const PinIcon = line("M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11Z", "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z");
export const PinOffIcon = line("M7 5.9A6.5 6.5 0 0 1 18.5 10c0 1.7-.6 3.4-1.5 5M14.8 18.2A25 25 0 0 1 12 21s-6.5-5.6-6.5-11c0-.6.1-1.2.2-1.7", "M4 4l16 16");
export const RouteIcon = line("M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M8 18h7a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-6h7");
export const CheckIcon = line("M5 12.5 10 17.5 19.5 7");
export const WarningIcon = line("M12 4 3 19.5h18L12 4Z", "M12 10v4.5M12 17.2v.1");
export const InfoIcon = line("M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z", "M12 11.5v4.5M12 8.2v.1");
export const BackIcon = line("M14.5 5.5 8 12l6.5 6.5");
export const NextIcon = line("M9.5 5.5 16 12l-6.5 6.5");
export const ArrowIcon = line("M4.5 12h15M13.5 6l6 6-6 6");
export const ClockIcon = line("M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z", "M12 7.5V12l3 2");
export const LockIcon = line("M7 10.5h10a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5V12A1.5 1.5 0 0 1 7 10.5Z", "M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5");
export const PlusIcon = line("M12 5v14M5 12h14");
export const GaugeIcon = line("M4.2 17.5a8.5 8.5 0 1 1 15.6 0", "M12 14.5l3.5-4.5", "M12 16a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z");
export const ShieldIcon = line("M12 3.5 5 6v5.5c0 4.3 2.9 7.5 7 9 4.1-1.5 7-4.7 7-9V6l-7-2.5Z", "M9 12l2.2 2.2L15.3 10");
export const ListIcon = line("M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01");
export const BuildingIcon = line("M5 20.5V5A1.5 1.5 0 0 1 6.5 3.5h7A1.5 1.5 0 0 1 15 5v15.5", "M15 10h2.5A1.5 1.5 0 0 1 19 11.5v9M3.5 20.5h17", "M8.5 8h3M8.5 12h3M8.5 16h3");
export const CameraIcon = line("M5 7.5h2.5L9 5h6l1.5 2.5H19A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V9A1.5 1.5 0 0 1 5 7.5Z", "M12 16.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z");
export const TicketIcon = line("M6.5 3.5h11v17l-2.75-1.8L12 20.5l-2.75-1.8L6.5 20.5v-17Z", "M9.5 8h5M9.5 12h5");
export const PauseIcon = line("M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z", "M10 9v6M14 9v6");
export const TruckIcon = line("M3 7.5 13 6v9.5H3v-8Z", "M13 9.5h4l3.5 3.5v2.5H13", "M7 18.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM17 18.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z");
export const TerminalIcon = line("M5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 5Z", "M7.5 9.5 10 12l-2.5 2.5M12 14.5h4");
export const RecordIcon = line("M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z");

/** 스마트배차 로고: 짐칸을 든 덤프트럭 */
export function TruckLogo({ className = "size-8" }: IconProps) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#2563eb" />
      <path d="M5.5 9.2 17.3 6.4a.9.9 0 0 1 1.1.9v8.9H8.2a1.5 1.5 0 0 1-1.4-1L5 10.3a.9.9 0 0 1 .5-1.1Z" fill="#fff" />
      <path d="M20 11h3.7a1.5 1.5 0 0 1 1.2.6l2.3 3.1c.2.3.3.6.3.9v3.9a1 1 0 0 1-1 1H20V11Z" fill="#bfdbfe" />
      <path d="M6 18h12.5v2.5H7a1 1 0 0 1-1-1V18Z" fill="#fff" />
      <circle cx="11" cy="22" r="3" fill="#0f2744" stroke="#fff" strokeWidth="1.6" />
      <circle cx="22.5" cy="22" r="3" fill="#0f2744" stroke="#fff" strokeWidth="1.6" />
    </svg>
  );
}
