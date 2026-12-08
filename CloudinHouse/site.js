const revealTargets = document.querySelectorAll(
  ".hero-copy, .hero-card, .trust-strip > div, .section-heading, .offer-card"
);

const interactiveCards = document.querySelectorAll(".hero-card, .offer-card");
const canTilt = window.matchMedia("(hover: hover) and (pointer: fine)").matches
  && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (canTilt) {
  interactiveCards.forEach(card => {
    card.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse") return;
      const bounds = card.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      const tiltX = (0.5 - y) * 12;
      const tiltY = (x - 0.5) * 12;

      card.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
      card.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
      card.style.setProperty("--pointer-x", `${(x * 100).toFixed(1)}%`);
      card.style.setProperty("--pointer-y", `${(y * 100).toFixed(1)}%`);
      card.classList.add("pointer-active");
    });

    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--tilt-x", "0deg");
      card.style.setProperty("--tilt-y", "0deg");
      card.classList.remove("pointer-active");
    });
  });
}

if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.12 });

  revealTargets.forEach(target => {
    target.classList.add("reveal");
    observer.observe(target);
  });
} else {
  revealTargets.forEach(target => target.classList.add("is-visible"));
}
