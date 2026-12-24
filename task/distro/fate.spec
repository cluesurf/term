# fate's rpm, built by task/distro/fedora.sh from a release payload already unpacked in %{_sourcedir}/fate.
# version and summary are defined on the rpmbuild line. The payload is the release as built: nothing is
# compiled here, so nothing is stripped, no debug package is split off, and no dependency is guessed from its files.
%global debug_package %{nil}
%global __os_install_post %{nil}
%global __strip /bin/true

Name:           fate
Version:        %{version}
Release:        1
Summary:        %{summary}
License:        Apache-2.0
URL:            https://fate.surf
AutoReqProv:    no

%description
The fate command: the compiler, the package manager, the test runner and the
language server of the Fate language, compiled to a standalone native binary.

%install
mkdir -p %{buildroot}/usr/lib %{buildroot}/usr/bin
cp -a %{_sourcedir}/fate %{buildroot}/usr/lib/fate
if [ -x %{buildroot}/usr/lib/fate/call/fate ]; then
  ln -s ../lib/fate/call/fate %{buildroot}/usr/bin/fate
else
  ln -s ../lib/fate/bin/fate %{buildroot}/usr/bin/fate
fi

%files
/usr/lib/fate
/usr/bin/fate
