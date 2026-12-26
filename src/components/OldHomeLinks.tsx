"use client";

import { useEffect } from "react";

const MOVED = ["#portfolio", "#snapshot", "#founder", "#contact", "#wonderhome", "#wonderworks", "#wonderjobs", "#wondercreator", "#wonderark", "#wonderid"];

/** Links to a section of the old investor home page (/#portfolio and so on) go to where it lives now. */
export function OldHomeLinks() {
  useEffect(() => {
    const { hash } = window.location;
    if (MOVED.includes(hash)) window.location.replace(`/portfolio${hash.replace("wonderjobs", "wonderworks")}`);
  }, []);
  return null;
}
