{
  description = "PocketCart Game Maker: build original NES games and test them on PocketCart";

  # One exact nixpkgs commit (nixos-26.05), so everyone builds with the same cc65 and gets the same ROM bytes.
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/70cc4559b10a6062b05ff1af17e0add065ccaed9";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forEach = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forEach (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.cc65
            pkgs.gnumake
            pkgs.python3
            pkgs.nodejs
            pkgs.chromium
          ]
          ++ pkgs.lib.optional (pkgs.lib.meta.availableOn pkgs.stdenv.hostPlatform pkgs.mesen) pkgs.mesen;
          CHROMIUM_PATH = "${pkgs.chromium}/bin/chromium";
        };
      });
    };
}
