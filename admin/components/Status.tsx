export function Status({ name, value }: { name: string; value?: boolean }) {
  return (
    <div className="flex items-center justify-between border-t border-black/10 py-5">
      {name}
      <span
        className={
          "rounded-full px-4 py-1 text-sm " +
          (value
            ? "bg-teal-100 text-teal-900"
            : "bg-orange-100 text-orange-900")
        }
      >
        {value === undefined ? "Unknown" : value ? "Online" : "Unavailable"}
      </span>
    </div>
  );
}
