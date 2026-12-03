const iconPaths = {
  book: "M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2zm0 0v15",
  layers: "m12 2 10 5-10 5L2 7l10-5zm-10 9 10 5 10-5M2 15l10 5 10-5",
  cards:
    "M7 6 19 4a2 2 0 0 1 2.3 1.7l1.4 8.6a2 2 0 0 1-1.7 2.3l-12 2a2 2 0 0 1-2.3-1.7L5.3 8.3A2 2 0 0 1 7 6zm-4 5-1 7a2 2 0 0 0 1.7 2.3L14 22",
  search: "M15 15l6 6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z",
};

export default function LearningIcon({
  name,
}: {
  name: keyof typeof iconPaths;
}) {
  return (
    <svg
      className="yume-home__icon"
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}
