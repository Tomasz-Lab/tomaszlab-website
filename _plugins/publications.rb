# Publications: normalise dates, build sort keys, link authors to members, and
# attach each member's publications. A link to an unknown person fails the build.
Jekyll::Hooks.register :site, :post_read do |site|
  people = site.collections["members"].docs.to_h { |d| [File.basename(d.path, ".*"), d] }

  site.collections["publications"].docs.each do |pub|
    pub.data["pub_date"] = pub.data["pub_date"].to_s[0, 10]
    y, m, d = pub.data["pub_date"].split("-")
    pub.data["sort_key"] = [y, m || "00", d || "00"].join("-")
    pub.data["kind"] ||= "article" # article, preprint or dataset; the page groups on this

    (pub.data["authors"] || []).each do |a|
      a["person"] = nil if a["person"].to_s.empty?
      next unless a["person"]
      member = people[a["person"]] or raise Jekyll::Errors::FatalException, "#{pub.basename}: no member file for person '#{a["person"]}'"
      (member.data["publications"] ||= []) << pub
    end
  end

  people.each_value do |m|
    m.data["publications"] = (m.data["publications"] || []).uniq.sort_by { |p| p.data["sort_key"] }.reverse
  end
end
