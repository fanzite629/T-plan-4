using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;

/* JSON for the desktop shell and the connector host.
   .NET Framework's JavaScriptSerializer is not available on modern .NET, so this class gives the same
   shapes on top of System.Text.Json, and the calling code stays as it was:
   - objects become Dictionary<string, object>;
   - arrays become ArrayList from Deserialize<T> and object[] from DeserializeObject, as before;
   - whole numbers become int (or long when larger), other numbers decimal; true/false become bool;
   - Serialize writes Chinese text as is rather than as \u escapes, so saved files stay readable. */
internal sealed class Json
{
    static readonly JsonSerializerOptions Options = new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, MaxDepth = 128 };
    static readonly JsonDocumentOptions ReadOptions = new JsonDocumentOptions { MaxDepth = 128 };
    readonly int maxLength;

    internal Json(int maxLength) { this.maxLength = maxLength; }

    internal string Serialize(object value)
    {
        string text = JsonSerializer.Serialize(value, value == null ? typeof(object) : value.GetType(), Options);
        if (text.Length > maxLength) throw new InvalidOperationException("JSON 内容过长");
        return text;
    }

    internal T Deserialize<T>(string text) where T : class
    {
        object value = Parse(text, false);
        if (value == null) return null;
        var typed = value as T;
        if (typed == null) throw new InvalidOperationException("JSON 内容不是预期的格式");
        return typed;
    }

    internal object DeserializeObject(string text) { return Parse(text, true); }

    object Parse(string text, bool arraysAsObjectArray)
    {
        if (text == null) throw new ArgumentNullException("text");
        if (text.Length > maxLength) throw new ArgumentException("JSON 内容过长");
        using (var document = JsonDocument.Parse(text, ReadOptions)) return Convert(document.RootElement, arraysAsObjectArray);
    }

    static object Convert(JsonElement element, bool arraysAsObjectArray)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                var map = new Dictionary<string, object>();
                foreach (var property in element.EnumerateObject()) map[property.Name] = Convert(property.Value, arraysAsObjectArray);
                return map;
            case JsonValueKind.Array:
                var list = new ArrayList();
                foreach (var item in element.EnumerateArray()) list.Add(Convert(item, arraysAsObjectArray));
                return arraysAsObjectArray ? list.ToArray() : list;
            case JsonValueKind.String: return element.GetString();
            case JsonValueKind.True: return true;
            case JsonValueKind.False: return false;
            case JsonValueKind.Null: return null;
            case JsonValueKind.Number:
                int small; long large; decimal exact;
                string raw = element.GetRawText();
                bool whole = raw.IndexOfAny(new[] { '.', 'e', 'E' }) < 0;
                if (whole && element.TryGetInt32(out small)) return small;
                if (whole && element.TryGetInt64(out large)) return large;
                if (decimal.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out exact)) return exact;
                return element.GetDouble();
            default: return null;
        }
    }
}
