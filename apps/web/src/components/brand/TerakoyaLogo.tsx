import React from "react";

export interface TerakoyaLogoProps {
  variant?: "full" | "mark";
  className?: string;
}

export function TerakoyaLogo({
  variant = "full",
  className = "",
}: TerakoyaLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <svg
        width="36"
        height="36"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Logo Terakoya"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="9"
          fill="#F2ECE1"
          stroke="#DED5C5"
          strokeWidth="1.5"
        />
        {/* Minimalist Terakoya curved gabled roof */}
        <path
          d="M7 17.5C11.5 16.5 16.2 13.8 20 10C23.8 13.8 28.5 16.5 33 17.5"
          stroke="#1B2A4A"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 16.5L20 11.8L27.5 16.5"
          stroke="#C84B31"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Open book pages */}
        <path
          d="M10.5 21.5C13.6 20.6 17.2 21.1 20 22.8V30.5C17.2 29 13.6 28.5 10.5 29.3V21.5Z"
          fill="#FFFFFF"
          stroke="#1B2A4A"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M29.5 21.5C26.4 20.6 22.8 21.1 20 22.8V30.5C22.8 29 26.4 28.5 29.5 29.3V21.5Z"
          fill="#FFFFFF"
          stroke="#1B2A4A"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <line
          x1="13.5"
          y1="24.5"
          x2="17.2"
          y2="25"
          stroke="#C84B31"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <line
          x1="22.8"
          y1="25"
          x2="26.5"
          y2="24.5"
          stroke="#1B2A4A"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
      {variant === "full" ? (
        <span className="font-serif text-xl font-semibold tracking-tight text-sumi">
          Terakoya
        </span>
      ) : null}
    </span>
  );
}
