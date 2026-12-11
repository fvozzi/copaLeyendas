[out:json][timeout:180];
area["ISO3166-1"="AR"][admin_level=2]->.argentina;
(
  nwr(area.argentina)["sport"="pelota"];
  nwr(area.argentina)["name"~"pelota paleta|trinquete|frontón|fronton",i];
);
out center tags;
