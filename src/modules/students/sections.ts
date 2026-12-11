// The student profile's sections. Kept free of database code so browser forms can import it.
export type StudentSection = "about" | "study" | "needs" | "living" | "emergency";
export const STUDENT_SECTIONS: StudentSection[] = ["about", "study", "needs", "living", "emergency"];
