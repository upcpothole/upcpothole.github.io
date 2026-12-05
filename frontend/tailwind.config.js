/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#edf5f0",
          100: "#d7ebe0",
          200: "#b0d7c1",
          300: "#7fbd9d",
          400: "#4d9f78",
          500: "#268258",
          600: "#19734b",
          700: "#145c3c",
          800: "#114a31",
          900: "#0e3c29",
        },
        canvas: "#f4f6f3",
        ink: "#1f2937",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.12)",
      },
    },
  },
  plugins: [],
};
