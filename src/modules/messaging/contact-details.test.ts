import { describe, expect, it } from "vitest";
import { MASK, maskContactDetails, screenMessage } from "./contact-details";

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

describe("screening messages before a stay", () => {
  it.each(["I'm at 12 Willow Street, Kooringal", "unit 3/45 Fitzmaurice St", "BSB 062-000 account 12345678", "my licence is NC1234567", "passport PA1234567"])("hides %s", (text) => {
    expect(screenMessage(text).text).toContain(MASK);
  });

  it("hides swearing but not innocent words", () => {
    expect(screenMessage("this is fucking great").text).toBe("this is **** great");
    expect(screenMessage("Scunthorpe class assessment").masked).toBe(false);
  });

  it.each(["I can pay $20 more a week than the listed rent", "Happy to pay extra on top of the asking price", "has anyone offered more?", "I'd like to outbid the others"])("flags rent bidding: %s", (text) => {
    expect(screenMessage(text).rentBidding).toBe(true);
  });

  it("doesn't flag ordinary questions about rent", () => {
    expect(screenMessage("Does the $250 a week include power and internet?").rentBidding).toBe(false);
    expect(screenMessage("The room is $250 a week and available from 1 February 2027.").masked).toBe(false);
  });
});
