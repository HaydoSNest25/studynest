import { describe, expect, it } from "vitest";
import { MASK, maskContactDetails } from "./contact-details";

describe("contact detail masking", () => {
  it.each([
    "Call me on 0412 345 678",
    "ring +61 412-345-678 any time",
    "landline (02) 6921 1234",
    "email jo.host@example.com",
    "jo dot host at gmail dot com",
    "jo at gmail dot com",
    "see www.myplace.com.au",
    "https://facebook.com/jo",
    "insta @jo_the_host",
    "zero four one two three four five six seven eight",
    "check jo-rooms.com.au for photos",
  ])("hides %s", (text) => {
    const result = maskContactDetails(text);
    expect(result.masked).toBe(true);
    expect(result.text).toContain(MASK);
  });

  it.each([
    "The room is $250 a week and available from 1 February 2027.",
    "It's 5 minutes from CSU, bus 961 stops out the front.",
    "We have 2 dogs and 1 cat. Bond is 4 weeks.",
    "Is the room still free at 3pm on the 14th?",
  ])("leaves ordinary text alone: %s", (text) => {
    expect(maskContactDetails(text)).toEqual({ text, masked: false });
  });
});
