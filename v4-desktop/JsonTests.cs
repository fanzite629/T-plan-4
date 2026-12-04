using System;
using System.Collections;
using System.Collections.Generic;

/* Json.cs replaces .NET Framework's JavaScriptSerializer. These checks pin the shapes the shell relies on:
   page messages, connector config, handoff files and the saved state are all read through it. */
static class JsonTests
{
    static int failed;
    static void Check(bool ok, string label) { Console.WriteLine((ok ? "PASS " : "FAIL ") + label); if (!ok) failed++; }

    static int Main()
    {
        var json = new Json(1000000);

        var message = json.Deserialize<Dictionary<string, object>>("{\"kind\":\"timer-state\",\"id\":\"a1\",\"view\":{\"title\":\"复习\",\"index\":1,\"total\":5,\"running\":true,\"remainingMs\":2395000,\"at\":1764727200000,\"ratio\":0.25},\"tags\":[\"考试\",2],\"none\":null}");
        Check(message["kind"] is string && (string)message["kind"] == "timer-state", "strings stay strings");
        var view = message["view"] as Dictionary<string, object>;
        Check(view != null, "nested object is Dictionary<string, object>");
        Check(view["index"] is int && (int)view["index"] == 1, "small whole number is int");
        Check(view["at"] is long && (long)view["at"] == 1764727200000L, "large whole number is long");
        Check(view["ratio"] is decimal && (decimal)view["ratio"] == 0.25m, "fraction is decimal");
        Check(view["running"] is bool && (bool)view["running"], "true is bool");
        Check(Convert.ToInt32(view["total"]) == 5 && Convert.ToDouble(view["remainingMs"]) == 2395000d, "Convert reads numbers as before");
        Check(message["tags"] is ArrayList && ((ArrayList)message["tags"]).Count == 2, "array is ArrayList from Deserialize");
        Check(message.ContainsKey("none") && message["none"] == null, "null is kept as a null entry");
        Check(json.DeserializeObject("[{\"a\":1}]") is object[], "array is object[] from DeserializeObject");
        Check(json.Deserialize<Dictionary<string, object>>("null") == null, "null document gives null");

        bool threw = false;
        try { json.Deserialize<Dictionary<string, object>>("[1,2]"); } catch (InvalidOperationException) { threw = true; }
        Check(threw, "wrong top-level shape is rejected");
        threw = false;
        try { json.Deserialize<Dictionary<string, object>>("{bad json}"); } catch (Exception) { threw = true; }
        Check(threw, "malformed JSON is rejected");

        string text = json.Serialize(new { kind = "connector-response", id = "x", result = new Dictionary<string, object> { { "ok", true }, { "list", new ArrayList { 1, "二" } }, { "n", 2.5m } } });
        Check(text == "{\"kind\":\"connector-response\",\"id\":\"x\",\"result\":{\"ok\":true,\"list\":[1,\"二\"],\"n\":2.5}}", "serialize anonymous objects, dictionaries and lists; Chinese is not escaped");
        Check(json.Serialize(message).Contains("\"at\":1764727200000"), "round trip keeps large numbers");
        Check(json.Serialize(null) == "null", "null serializes as null");

        threw = false;
        try { new Json(10).Serialize(new { text = "longer than ten" }); } catch (InvalidOperationException) { threw = true; }
        Check(threw, "length limit applies to output");
        threw = false;
        try { new Json(10).DeserializeObject("{\"text\":\"longer than ten\"}"); } catch (ArgumentException) { threw = true; }
        Check(threw, "length limit applies to input");

        Console.WriteLine(failed == 0 ? "All JSON checks passed." : failed + " JSON check(s) failed.");
        return failed == 0 ? 0 : 1;
    }
}
